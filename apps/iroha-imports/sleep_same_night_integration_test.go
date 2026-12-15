//go:build integration

package imports

import (
	"testing"
	"time"

	coreimports "github.com/azusachino/iroha/apps/iroha-core/imports"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// One night reported by both an HAE push and a native Apple Health export must
// resolve to one canonical session carrying both observations, and an
// afternoon nap the same day must stay its own session (slice 69).
func TestIntegrationSleepSameNightTwoSourcesOneSessionNapStaysANap(t *testing.T) {
	db := openImportsIntegrationDB(t)
	service := NewServiceWithRegistry(db, nil, DefaultParserVersion, nil, nil, mustProviderRegistry(t))
	now := time.Now().UTC()

	haeRawID, haeInstanceID, _, haeJobID, haeSnapshotID := createDailySummaryEvidence(t, db, "night2-hae", coreimports.KindHealthAutoExport, now)
	appleRawID, appleInstanceID, _, _, appleSnapshotID := createDailySummaryEvidence(t, db, "night2-export", coreimports.KindAppleHealthExport, now)
	napSnapshotID := uuid.New()
	if err := db.Create(&models.ImportSnapshot{ID: napSnapshotID, ImportJobID: haeJobID, RawFileID: haeRawID, SHA256: "night2-nap", ParserVersion: DefaultParserVersion, CreatedAt: now.Add(time.Minute)}).Error; err != nil {
		t.Fatalf("create nap snapshot: %v", err)
	}
	rawIDs := []uuid.UUID{haeRawID, appleRawID}
	instanceIDs := []uuid.UUID{haeInstanceID, appleInstanceID}
	t.Cleanup(func() {
		_ = db.Exec("update tb_sleep_sessions set selected_observation_id = null where first_raw_file_id in ?", rawIDs).Error
		_ = db.Where("first_raw_file_id in ?", rawIDs).Delete(&models.SleepSession{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.SourceObservation{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.ImportSnapshot{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.SourceReceipt{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.ImportJob{}).Error
		_ = db.Where("id in ?", instanceIDs).Delete(&models.SourceInstance{}).Error
		_ = db.Where("id in ?", rawIDs).Delete(&models.RawFile{}).Error
	})

	tokyo, err := time.LoadLocation("Asia/Tokyo")
	if err != nil {
		t.Fatal(err)
	}
	dateAt := func(at time.Time) time.Time {
		return time.Date(at.Year(), at.Month(), at.Day(), 0, 0, 0, 0, time.UTC)
	}
	nightStart := time.Date(2031, 3, 11, 23, 56, 0, 0, tokyo)
	persist := func(rawID, snapshotID uuid.UUID, session observations.Sleep) {
		t.Helper()
		if err := db.Transaction(func(tx *gorm.DB) error {
			return service.persistSleepSession(tx, models.RawFile{ID: rawID}, session, snapshotID, false)
		}); err != nil {
			t.Fatalf("persist sleep session from %s: %v", session.Source, err)
		}
	}

	// HAE's later push of the night: 23:56 → 06:56.
	haeNight := observations.Sleep{
		WakeDate:   dateAt(time.Date(2031, 3, 12, 6, 56, 0, 0, tokyo)),
		StartedAt:  nightStart,
		EndedAt:    time.Date(2031, 3, 12, 6, 56, 0, 0, tokyo),
		TimeInBedS: 7 * 3600, AsleepS: 24840, Efficiency: 24840.0 / (7 * 3600),
		IsMainSleep: true, CoreS: 15012, DeepS: 2592, RemS: 6480, Source: "health_auto_export",
	}
	persist(haeRawID, haeSnapshotID, haeNight)

	var sessions int64
	if err := db.Model(&models.SleepSession{}).Where("first_raw_file_id in ?", rawIDs).Count(&sessions).Error; err != nil {
		t.Fatalf("count sessions after HAE night: %v", err)
	}
	if sessions != 1 {
		t.Fatalf("sessions after HAE night = %d, want 1", sessions)
	}

	// The native export's copy of the same night: 23:30 → 06:30, overlapping,
	// same wake date — one session, two observations, and the export wins the
	// canonical row on the documented source priority ladder.
	appleNight := observations.Sleep{
		WakeDate:   dateAt(time.Date(2031, 3, 12, 6, 30, 0, 0, tokyo)),
		StartedAt:  time.Date(2031, 3, 11, 23, 30, 0, 0, tokyo),
		EndedAt:    time.Date(2031, 3, 12, 6, 30, 0, 0, tokyo),
		TimeInBedS: 7 * 3600, AsleepS: 24300, Efficiency: 24300.0 / (7 * 3600),
		IsMainSleep: true, CoreS: 14400, DeepS: 2700, RemS: 7200, Source: "Apple Watch",
		Segments: []observations.SleepSegment{{
			Stage: "core", StartedAt: time.Date(2031, 3, 11, 23, 30, 0, 0, tokyo),
			EndedAt: time.Date(2031, 3, 12, 4, 0, 0, 0, tokyo), Source: "Apple Watch",
		}},
	}
	persist(appleRawID, appleSnapshotID, appleNight)

	var night models.SleepSession
	if err := db.Where("first_raw_file_id in ?", rawIDs).Order("started_at").First(&night).Error; err != nil {
		t.Fatalf("load canonical night: %v", err)
	}
	var sessionCount, observationLinks int64
	if err := db.Model(&models.SleepSession{}).Where("first_raw_file_id in ?", rawIDs).Count(&sessionCount).Error; err != nil {
		t.Fatalf("count sessions after export night: %v", err)
	}
	if err := db.Raw(`select count(*) from tb_sleep_session_observations where sleep_session_id = ?`, night.ID).Scan(&observationLinks).Error; err != nil {
		t.Fatalf("count observation links: %v", err)
	}
	if sessionCount != 1 || observationLinks != 2 {
		t.Errorf("one night from two sources = %d sessions with %d observation links, want 1 session with 2", sessionCount, observationLinks)
	}
	if !night.EndedAt.Equal(appleNight.EndedAt) || night.Source != appleNight.Source {
		t.Errorf("canonical night = %s → %s (%s), want the export's window (Apple Watch wins the ladder)", night.StartedAt, night.EndedAt, night.Source)
	}

	// An afternoon nap the same wake date does not overlap the night and must
	// stay its own session.
	nap := observations.Sleep{
		WakeDate:   haeNight.WakeDate,
		StartedAt:  time.Date(2031, 3, 12, 13, 0, 0, 0, tokyo),
		EndedAt:    time.Date(2031, 3, 12, 13, 45, 0, 0, tokyo),
		TimeInBedS: 45 * 60, AsleepS: 43 * 60, Efficiency: (43 * 60.0) / (45 * 60.0),
		IsMainSleep: false, Source: "health_auto_export",
	}
	persist(haeRawID, napSnapshotID, nap)

	var napRow models.SleepSession
	if err := db.Where("first_raw_file_id = ? and is_main_sleep = false", haeRawID).First(&napRow).Error; err != nil {
		t.Fatalf("load nap session: %v", err)
	}
	if err := db.Model(&models.SleepSession{}).Where("first_raw_file_id in ?", rawIDs).Count(&sessionCount).Error; err != nil {
		t.Fatalf("count sessions after nap: %v", err)
	}
	if sessionCount != 2 {
		t.Errorf("sessions after afternoon nap = %d, want 2 (night + nap)", sessionCount)
	}
	if napRow.ID == night.ID {
		t.Errorf("nap merged into the night session; want its own row")
	}
}
