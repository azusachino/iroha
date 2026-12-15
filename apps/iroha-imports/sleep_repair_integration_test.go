//go:build integration

package imports

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	coreimports "github.com/azusachino/iroha/apps/iroha-core/imports"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-providers/parsers"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// A night stored under the v7 observation key (which still carried the night's
// ended_at as a trailing |suffix) must be repaired in place by a v8 reprocess:
// the same source observation is found, re-keyed and refreshed, so the night
// ends selected with the corrected values instead of gaining a second
// observation beside the stale key (#292).
func TestIntegrationSleepReprocessAfterKeyChangeRepairsSelectedNight(t *testing.T) {
	db := openImportsIntegrationDB(t)
	service := NewServiceWithRegistry(db, nil, DefaultParserVersion, nil, nil, mustProviderRegistry(t))
	now := time.Now().UTC()

	haeRawID, haeInstanceID, _, haeJobID, haeSnapshotID := createDailySummaryEvidence(t, db, "rekey-hae", coreimports.KindHealthAutoExport, now)
	rawIDs := []uuid.UUID{haeRawID}
	t.Cleanup(func() {
		_ = db.Exec("update tb_sleep_sessions set selected_observation_id = null where first_raw_file_id in ?", rawIDs).Error
		_ = db.Where("first_raw_file_id in ?", rawIDs).Delete(&models.SleepSession{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.SourceObservation{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.ImportSnapshot{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.SourceReceipt{}).Error
		_ = db.Where("raw_file_id in ?", rawIDs).Delete(&models.ImportJob{}).Error
		_ = db.Where("id = ?", haeInstanceID).Delete(&models.SourceInstance{}).Error
		_ = db.Where("id in ?", rawIDs).Delete(&models.RawFile{}).Error
	})

	tokyo, err := time.LoadLocation("Asia/Tokyo")
	if err != nil {
		t.Fatal(err)
	}
	nightStart := time.Date(2031, 3, 11, 23, 56, 0, 0, tokyo)
	nightEnd := time.Date(2031, 3, 12, 6, 56, 0, 0, tokyo)
	wakeDate := time.Date(2031, 3, 12, 0, 0, 0, 0, time.UTC)

	// The v7 parser read asleep=1.4h beside totalSleep=6.69h as a 1.4h nap:
	// asleep_s=5040, is_main_sleep=false. Its observation key still carried
	// the ended_at suffix v8 dropped.
	legacyKey := strings.Join([]string{
		"health_auto_export",
		wakeDate.Format("2006-01-02"),
		nightStart.Format(time.RFC3339Nano),
		nightEnd.Format(time.RFC3339Nano),
	}, "|")
	obsID := uuid.New()
	sessionID := uuid.New()
	// Seeded in FK order; the selection pointer is set once both rows exist.
	seedSession := models.SleepSession{
		ID: sessionID, WakeDate: wakeDate, StartedAt: nightStart, EndedAt: nightEnd,
		TimeInBedS: 25200, AsleepS: 5040, Efficiency: 0.2, IsMainSleep: false,
		CoreS: 14400, DeepS: 2520, RemS: 7200, AwakeS: 360, UnspecifiedS: 0,
		Source: "health_auto_export", FirstRawFileID: haeRawID,
		CreatedAt: now, UpdatedAt: now,
	}
	if err := db.Create(&seedSession).Error; err != nil {
		t.Fatalf("seed v7 sleep session: %v", err)
	}
	seedSource := models.SourceObservation{
		ID: obsID, SourceInstanceID: haeInstanceID, Provider: "apple_health", SourceKind: "sleep",
		SourceKey: legacyKey, ContentHash: "rekey-seed-v7", RawFileID: haeRawID,
		FirstSeenSnapshotID: &haeSnapshotID, LastSeenSnapshotID: &haeSnapshotID, CreatedAt: now, UpdatedAt: now,
	}
	if err := db.Create(&seedSource).Error; err != nil {
		t.Fatalf("seed v7 source observation: %v", err)
	}
	seedObservation := models.SleepObservation{
		ID: obsID, SleepSessionID: sessionID, WakeDate: wakeDate, StartedAt: nightStart, EndedAt: nightEnd,
		TimeInBedS: 25200, AsleepS: 5040, Efficiency: 0.2, IsMainSleep: false,
		CoreS: 14400, DeepS: 2520, RemS: 7200, AwakeS: 360, UnspecifiedS: 0,
		Source: "health_auto_export", MatchStatus: "canonical", CreatedAt: now, UpdatedAt: now,
	}
	if err := db.Create(&seedObservation).Error; err != nil {
		t.Fatalf("seed v7 sleep observation: %v", err)
	}
	if err := db.Model(&models.SleepSession{}).Where("id = ?", sessionID).Update("selected_observation_id", obsID).Error; err != nil {
		t.Fatalf("seed selection pointer: %v", err)
	}
	if err := db.Exec(`insert into tb_sleep_session_observations (sleep_session_id, sleep_observation_id, is_preferred)
values (?, ?, true)`, sessionID, obsID).Error; err != nil {
		t.Fatalf("seed session observation link: %v", err)
	}

	// Reprocessing the same push at v8 re-derives the night: totalSleep=6.69h
	// wins over the unstaged asleep=1.4h, so the night repairs to a main sleep.
	body := []byte(`{"data":{"metrics":[{"name":"sleep_analysis","units":"hr","data":[
		{"sleepStart":"2031-03-11 23:56:00 +0900","sleepEnd":"2031-03-12 06:56:00 +0900","asleep":1.4,"totalSleep":6.69,"core":4,"deep":0.7,"rem":2,"awake":0.1}]}]}}`)
	path := filepath.Join(t.TempDir(), "health-auto-export.json")
	if err := os.WriteFile(path, body, 0o600); err != nil {
		t.Fatalf("write reprocess body: %v", err)
	}
	reprocessSnapshotID := uuid.New()
	if err := db.Create(&models.ImportSnapshot{ID: reprocessSnapshotID, ImportJobID: haeJobID, RawFileID: haeRawID, SHA256: "rekey-reprocess", ParserVersion: DefaultParserVersion, CreatedAt: now.Add(time.Minute)}).Error; err != nil {
		t.Fatalf("create reprocess snapshot: %v", err)
	}
	parsed, err := parsers.ParseHealthAutoExport(path, "rekey-reprocess-hash", time.UTC)
	if err != nil {
		t.Fatalf("parse reprocess payload: %v", err)
	}
	if len(parsed.Sleep) != 1 {
		t.Fatalf("parsed sleep sessions = %d, want 1", len(parsed.Sleep))
	}
	if err := db.Transaction(func(tx *gorm.DB) error {
		return service.persistSleepSession(tx, models.RawFile{ID: haeRawID}, parsed.Sleep[0], reprocessSnapshotID, true)
	}); err != nil {
		t.Fatalf("reprocess sleep session: %v", err)
	}

	var sourceKeys []string
	if err := db.Model(&models.SourceObservation{}).
		Where("source_instance_id = ? and source_kind = ?", haeInstanceID, "sleep").
		Order("id").Pluck("source_key", &sourceKeys).Error; err != nil {
		t.Fatalf("list sleep source keys: %v", err)
	}
	if len(sourceKeys) != 1 {
		t.Fatalf("sleep source observations after reprocess = %d (%v), want 1", len(sourceKeys), sourceKeys)
	}
	wantKey := strings.Join([]string{"health_auto_export", wakeDate.Format("2006-01-02"), nightStart.Format(time.RFC3339Nano)}, "|")
	if sourceKeys[0] != wantKey {
		t.Errorf("source key = %q, want re-keyed %q", sourceKeys[0], wantKey)
	}

	var night models.SleepSession
	if err := db.First(&night, "id = ?", sessionID).Error; err != nil {
		t.Fatalf("load reprocessed night: %v", err)
	}
	if night.SelectedObservationID == nil || *night.SelectedObservationID != obsID {
		t.Errorf("selected observation = %v, want the re-keyed v7 observation %s", night.SelectedObservationID, obsID)
	}
	if diff := night.AsleepS - 24084; diff < -1 || diff > 1 {
		t.Errorf("asleep_s = %d, want ≈ 24084 (totalSleep 6.69h)", night.AsleepS)
	}
	if !night.IsMainSleep {
		t.Errorf("is_main_sleep = false, want true for a 6.69h night")
	}

	var links int64
	if err := db.Raw(`select count(*) from tb_sleep_session_observations where sleep_session_id = ?`, sessionID).Scan(&links).Error; err != nil {
		t.Fatalf("count observation links: %v", err)
	}
	if links != 1 {
		t.Errorf("observation links on the night = %d, want 1", links)
	}
	var refreshed models.SleepObservation
	if err := db.First(&refreshed, "id = ?", obsID).Error; err != nil {
		t.Fatalf("load refreshed observation: %v", err)
	}
	if refreshed.AsleepS != night.AsleepS || refreshed.IsMainSleep != night.IsMainSleep {
		t.Errorf("observation = asleep_s %d main %v, want the repaired %d/%v", refreshed.AsleepS, refreshed.IsMainSleep, night.AsleepS, night.IsMainSleep)
	}
}

// A later push from a lower-priority source must not take the canonical stage
// timeline away from the selected native export: the segments follow the
// selected observation, like the scalar columns already do (#292).
func TestIntegrationSleepLowerPriorityLaterPushKeepsSelectedStages(t *testing.T) {
	db := openImportsIntegrationDB(t)
	service := NewServiceWithRegistry(db, nil, DefaultParserVersion, nil, nil, mustProviderRegistry(t))
	now := time.Now().UTC()

	appleRawID, appleInstanceID, _, _, appleSnapshotID := createDailySummaryEvidence(t, db, "stages-export", coreimports.KindAppleHealthExport, now)
	haeRawID, haeInstanceID, _, _, haeSnapshotID := createDailySummaryEvidence(t, db, "stages-hae", coreimports.KindHealthAutoExport, now)
	rawIDs := []uuid.UUID{appleRawID, haeRawID}
	instanceIDs := []uuid.UUID{appleInstanceID, haeInstanceID}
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
	wakeDate := time.Date(2031, 3, 12, 0, 0, 0, 0, time.UTC)
	persist := func(rawID, snapshotID uuid.UUID, session observations.Sleep) {
		t.Helper()
		if err := db.Transaction(func(tx *gorm.DB) error {
			return service.persistSleepSession(tx, models.RawFile{ID: rawID}, session, snapshotID, false)
		}); err != nil {
			t.Fatalf("persist sleep session from %s: %v", session.Source, err)
		}
	}

	// The native export's night, with one granular stage segment.
	appleStageStart := time.Date(2031, 3, 11, 23, 30, 0, 0, tokyo)
	appleStageEnd := time.Date(2031, 3, 12, 4, 0, 0, 0, tokyo)
	appleNight := observations.Sleep{
		WakeDate:  wakeDate,
		StartedAt: appleStageStart, EndedAt: time.Date(2031, 3, 12, 6, 30, 0, 0, tokyo),
		TimeInBedS: 25200, AsleepS: 24300, Efficiency: 24300.0 / 25200.0,
		IsMainSleep: true, CoreS: 14400, DeepS: 2700, RemS: 7200, Source: "Apple Watch",
		Segments: []observations.SleepSegment{{
			Stage: "core", StartedAt: appleStageStart, EndedAt: appleStageEnd, Source: "Apple Watch",
		}},
	}
	persist(appleRawID, appleSnapshotID, appleNight)

	// A later overlapping HAE push loses the source ladder to the export.
	haeNight := observations.Sleep{
		WakeDate:  wakeDate,
		StartedAt: time.Date(2031, 3, 11, 23, 56, 0, 0, tokyo), EndedAt: time.Date(2031, 3, 12, 6, 56, 0, 0, tokyo),
		TimeInBedS: 25200, AsleepS: 24840, Efficiency: 24840.0 / 25200.0,
		IsMainSleep: true, CoreS: 15012, DeepS: 2592, RemS: 6480, Source: "health_auto_export",
	}
	persist(haeRawID, haeSnapshotID, haeNight)

	var sessionCount int64
	if err := db.Model(&models.SleepSession{}).Where("first_raw_file_id in ?", rawIDs).Count(&sessionCount).Error; err != nil {
		t.Fatalf("count sessions: %v", err)
	}
	if sessionCount != 1 {
		t.Fatalf("sessions after the later HAE push = %d, want 1", sessionCount)
	}
	var night models.SleepSession
	if err := db.Where("first_raw_file_id in ?", rawIDs).First(&night).Error; err != nil {
		t.Fatalf("load canonical night: %v", err)
	}
	if night.Source != appleNight.Source {
		t.Errorf("canonical source = %q, want the selected %q", night.Source, appleNight.Source)
	}
	var segments []models.SleepSegment
	if err := db.Where("session_id = ?", night.ID).Order("seq").Find(&segments).Error; err != nil {
		t.Fatalf("load canonical segments: %v", err)
	}
	if len(segments) != 1 {
		t.Fatalf("canonical segments after the later HAE push = %d, want the selected export's 1", len(segments))
	}
	if segments[0].Stage != "core" || !segments[0].StartedAt.Equal(appleStageStart) || !segments[0].EndedAt.Equal(appleStageEnd) {
		t.Errorf("canonical segment = %s %s → %s, want the export's core %s → %s",
			segments[0].Stage, segments[0].StartedAt, segments[0].EndedAt, appleStageStart, appleStageEnd)
	}
}

// The owner's post-merge cleanup deletes a stale duplicate HAE
// tb_sleep_sessions row; the delete cascades that session's sleep observation
// but keeps its tb_source_observations row (#293 release gate). Whichever
// order the v8 reprocess and the deletion run in, the next HAE touch of the
// night must not abort on the orphaned source observation: it re-attaches to
// the surviving Watch session, recreates the sleep observation, and leaves
// the Watch selection and its stage timeline intact.
func TestIntegrationSleepDuplicateSessionDeletionRecoversOnNextPush(t *testing.T) {
	db := openImportsIntegrationDB(t)
	service := NewServiceWithRegistry(db, nil, DefaultParserVersion, nil, nil, mustProviderRegistry(t))
	now := time.Now().UTC()

	t.Run("delete duplicate before reprocess", func(t *testing.T) {
		fx := seedV7DuplicateNight(t, db, tag("dupdel-first", now))
		deleteDuplicateHaeSession(t, db, fx)
		persistParsedHaeNight(t, db, service, fx, "reprocess", true)
		persistParsedHaeNight(t, db, service, fx, "push", false)
		assertRecoveredNight(t, db, fx)
	})

	t.Run("reprocess before delete", func(t *testing.T) {
		fx := seedV7DuplicateNight(t, db, tag("dupdel-second", now))
		persistParsedHaeNight(t, db, service, fx, "reprocess", true)
		deleteDuplicateHaeSession(t, db, fx)
		persistParsedHaeNight(t, db, service, fx, "push", false)
		assertRecoveredNight(t, db, fx)
	})
}

type duplicateNightTag struct {
	name string
	at   time.Time
}

func tag(name string, at time.Time) duplicateNightTag { return duplicateNightTag{name: name, at: at} }

type duplicateNightFixture struct {
	name                           string
	appleRawID, haeRawID           uuid.UUID
	appleInstanceID, haeInstanceID uuid.UUID
	haeJobID                       uuid.UUID
	watchObservationID             uuid.UUID
	watchSessionID                 uuid.UUID
	haeSessionID                   uuid.UUID
	wakeDate                       time.Time
	watchNightStart, watchNightEnd time.Time
	watchStageStart, watchStageEnd time.Time
}

// seedV7DuplicateNight seeds the live pre-cleanup shape of a two-source
// night: a native-export session and a stale duplicate HAE session, each with
// its own observation chain, the HAE key still carrying the v7 ended_at
// suffix.
func seedV7DuplicateNight(t *testing.T, db *gorm.DB, seed duplicateNightTag) duplicateNightFixture {
	t.Helper()
	now := seed.at
	appleRawID, appleInstanceID, _, _, appleSnapshotID := createDailySummaryEvidence(t, db, seed.name+"-export", coreimports.KindAppleHealthExport, now)
	haeRawID, haeInstanceID, _, haeJobID, haeSnapshotID := createDailySummaryEvidence(t, db, seed.name+"-hae", coreimports.KindHealthAutoExport, now)
	rawIDs := []uuid.UUID{appleRawID, haeRawID}
	instanceIDs := []uuid.UUID{appleInstanceID, haeInstanceID}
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
	fx := duplicateNightFixture{
		name:       seed.name,
		appleRawID: appleRawID, haeRawID: haeRawID,
		appleInstanceID: appleInstanceID, haeInstanceID: haeInstanceID,
		haeJobID:        haeJobID,
		wakeDate:        time.Date(2031, 3, 12, 0, 0, 0, 0, time.UTC),
		watchNightStart: time.Date(2031, 3, 11, 23, 30, 0, 0, tokyo),
		watchNightEnd:   time.Date(2031, 3, 12, 6, 30, 0, 0, tokyo),
		watchStageStart: time.Date(2031, 3, 11, 23, 30, 0, 0, tokyo),
		watchStageEnd:   time.Date(2031, 3, 12, 4, 0, 0, 0, tokyo),
	}
	haeNightStart := time.Date(2031, 3, 11, 23, 56, 0, 0, tokyo)
	haeNightEnd := time.Date(2031, 3, 12, 6, 56, 0, 0, tokyo)
	haeStageEnd := time.Date(2031, 3, 12, 3, 0, 0, 0, tokyo)

	fx.watchSessionID = uuid.New()
	fx.haeSessionID = uuid.New()
	fx.watchObservationID = uuid.New()
	haeObservationID := uuid.New()

	// Seeded in FK order; the selection pointers are set once both rows exist.
	watchSession := models.SleepSession{
		ID: fx.watchSessionID, WakeDate: fx.wakeDate, StartedAt: fx.watchNightStart, EndedAt: fx.watchNightEnd,
		TimeInBedS: 25200, AsleepS: 24300, Efficiency: 24300.0 / 25200.0, IsMainSleep: true,
		CoreS: 14400, DeepS: 2700, RemS: 7200, AwakeS: 360, UnspecifiedS: 0,
		Source: "Apple Watch", FirstRawFileID: appleRawID, CreatedAt: now, UpdatedAt: now,
	}
	haeSession := models.SleepSession{
		ID: fx.haeSessionID, WakeDate: fx.wakeDate, StartedAt: haeNightStart, EndedAt: haeNightEnd,
		TimeInBedS: 25200, AsleepS: 5040, Efficiency: 0.2, IsMainSleep: false,
		CoreS: 14400, DeepS: 2520, RemS: 7200, AwakeS: 360, UnspecifiedS: 0,
		Source: "health_auto_export", FirstRawFileID: haeRawID, CreatedAt: now, UpdatedAt: now,
	}
	for _, session := range []models.SleepSession{watchSession, haeSession} {
		if err := db.Create(&session).Error; err != nil {
			t.Fatalf("seed %s sleep session: %v", session.Source, err)
		}
	}

	// The HAE observation keeps the v7-era key with the ended_at suffix.
	watchKey := strings.Join([]string{"Apple Watch", fx.wakeDate.Format("2006-01-02"), fx.watchNightStart.Format(time.RFC3339Nano)}, "|")
	haeLegacyKey := strings.Join([]string{"health_auto_export", fx.wakeDate.Format("2006-01-02"), haeNightStart.Format(time.RFC3339Nano), haeNightEnd.Format(time.RFC3339Nano)}, "|")
	watchSource := models.SourceObservation{
		ID: fx.watchObservationID, SourceInstanceID: appleInstanceID, Provider: "apple_health", SourceKind: "sleep",
		SourceKey: watchKey, ContentHash: seed.name + "-watch-v7", RawFileID: appleRawID,
		FirstSeenSnapshotID: &appleSnapshotID, LastSeenSnapshotID: &appleSnapshotID, CreatedAt: now, UpdatedAt: now,
	}
	haeSource := models.SourceObservation{
		ID: haeObservationID, SourceInstanceID: haeInstanceID, Provider: "apple_health", SourceKind: "sleep",
		SourceKey: haeLegacyKey, ContentHash: seed.name + "-hae-v7", RawFileID: haeRawID,
		FirstSeenSnapshotID: &haeSnapshotID, LastSeenSnapshotID: &haeSnapshotID, CreatedAt: now, UpdatedAt: now,
	}
	for _, source := range []models.SourceObservation{watchSource, haeSource} {
		if err := db.Create(&source).Error; err != nil {
			t.Fatalf("seed %s source observation: %v", source.SourceKey, err)
		}
	}

	watchObservation := models.SleepObservation{
		ID: fx.watchObservationID, SleepSessionID: fx.watchSessionID, WakeDate: fx.wakeDate,
		StartedAt: fx.watchNightStart, EndedAt: fx.watchNightEnd,
		TimeInBedS: 25200, AsleepS: 24300, Efficiency: 24300.0 / 25200.0, IsMainSleep: true,
		CoreS: 14400, DeepS: 2700, RemS: 7200, AwakeS: 360, UnspecifiedS: 0,
		Source: "Apple Watch", MatchStatus: "canonical", CreatedAt: now, UpdatedAt: now,
	}
	haeObservation := models.SleepObservation{
		ID: haeObservationID, SleepSessionID: fx.haeSessionID, WakeDate: fx.wakeDate,
		StartedAt: haeNightStart, EndedAt: haeNightEnd,
		TimeInBedS: 25200, AsleepS: 5040, Efficiency: 0.2, IsMainSleep: false,
		CoreS: 14400, DeepS: 2520, RemS: 7200, AwakeS: 360, UnspecifiedS: 0,
		Source: "health_auto_export", MatchStatus: "canonical", CreatedAt: now, UpdatedAt: now,
	}
	for _, observation := range []models.SleepObservation{watchObservation, haeObservation} {
		if err := db.Create(&observation).Error; err != nil {
			t.Fatalf("seed %s sleep observation: %v", observation.Source, err)
		}
	}
	if err := db.Model(&models.SleepSession{}).Where("id = ?", fx.watchSessionID).Update("selected_observation_id", fx.watchObservationID).Error; err != nil {
		t.Fatalf("seed watch selection pointer: %v", err)
	}
	if err := db.Model(&models.SleepSession{}).Where("id = ?", fx.haeSessionID).Update("selected_observation_id", haeObservationID).Error; err != nil {
		t.Fatalf("seed hae selection pointer: %v", err)
	}
	for _, link := range []struct{ session, observation uuid.UUID }{
		{fx.watchSessionID, fx.watchObservationID},
		{fx.haeSessionID, haeObservationID},
	} {
		if err := db.Exec(`insert into tb_sleep_session_observations (sleep_session_id, sleep_observation_id, is_preferred)
values (?, ?, true)`, link.session, link.observation).Error; err != nil {
			t.Fatalf("seed session observation link: %v", err)
		}
	}
	// Each observation keeps its own stage evidence; the canonical timeline is
	// rebuilt from the selected observation's copy.
	for _, seg := range []struct {
		observationID uuid.UUID
		stage         string
		start, end    time.Time
		seq           int
	}{
		{fx.watchObservationID, "core", fx.watchStageStart, fx.watchStageEnd, 0},
		{haeObservationID, "core", haeNightStart, haeStageEnd, 0},
	} {
		if err := db.Exec(`insert into tb_sleep_observation_segments (id, sleep_observation_id, stage, started_at, ended_at, seq)
values (?, ?, ?, ?, ?, ?)`, uuid.New(), seg.observationID, seg.stage, seg.start, seg.end, seg.seq).Error; err != nil {
			t.Fatalf("seed observation segment: %v", err)
		}
	}
	return fx
}

// deleteDuplicateHaeSession runs the owner's cleanup SQL for one stale
// duplicate session: clear the selection pointer, then delete; the cascade
// removes the session's sleep observation but keeps its source observation.
func deleteDuplicateHaeSession(t *testing.T, db *gorm.DB, fx duplicateNightFixture) {
	t.Helper()
	if err := db.Exec(`update tb_sleep_sessions set selected_observation_id = null where id = ?`, fx.haeSessionID).Error; err != nil {
		t.Fatalf("clear duplicate selection pointer: %v", err)
	}
	if err := db.Exec(`delete from tb_sleep_sessions where id = ?`, fx.haeSessionID).Error; err != nil {
		t.Fatalf("delete duplicate session: %v", err)
	}
}

// persistParsedHaeNight replays one HAE push of the seeded night through the
// sleep import path: "reprocess" re-derives the same night at parser v8, the
// later push carries the same start with a later end, as HAE's rolling window
// sends it.
func persistParsedHaeNight(t *testing.T, db *gorm.DB, service *Service, fx duplicateNightFixture, step string, reprocess bool) {
	t.Helper()
	now := time.Now().UTC()
	nightEnd := "2031-03-12 06:56:00 +0900"
	stageEnd := "2031-03-12 03:00:00 +0900"
	if !reprocess {
		// The later push of the same night: same start, ten minutes later end.
		nightEnd = "2031-03-12 07:06:00 +0900"
		stageEnd = "2031-03-12 03:10:00 +0900"
	}
	body := []byte(`{"data":{"metrics":[{"name":"sleep_analysis","units":"hr","data":[
		{"sleepStart":"2031-03-11 23:56:00 +0900","sleepEnd":"` + nightEnd + `","asleep":1.4,"totalSleep":6.69,"core":4,"deep":0.7,"rem":2,"awake":0.1},
		{"startDate":"2031-03-11 23:56:00 +0900","endDate":"` + stageEnd + `","value":"core"}]}]}}`)
	path := filepath.Join(t.TempDir(), "health-auto-export.json")
	if err := os.WriteFile(path, body, 0o600); err != nil {
		t.Fatalf("write %s body: %v", step, err)
	}
	snapshotID := uuid.New()
	if err := db.Create(&models.ImportSnapshot{ID: snapshotID, ImportJobID: fx.haeJobID, RawFileID: fx.haeRawID, SHA256: fx.name + "-" + step, ParserVersion: DefaultParserVersion, CreatedAt: now}).Error; err != nil {
		t.Fatalf("create %s snapshot: %v", step, err)
	}
	parsed, err := parsers.ParseHealthAutoExport(path, fx.name+"-"+step+"-hash", time.UTC)
	if err != nil {
		t.Fatalf("parse %s payload: %v", step, err)
	}
	if len(parsed.Sleep) != 1 {
		t.Fatalf("parsed %s sleep sessions = %d, want 1", step, len(parsed.Sleep))
	}
	if err := db.Transaction(func(tx *gorm.DB) error {
		return service.persistSleepSession(tx, models.RawFile{ID: fx.haeRawID}, parsed.Sleep[0], snapshotID, reprocess)
	}); err != nil {
		t.Fatalf("%s sleep session: %v", step, err)
	}
}

// assertRecoveredNight pins the recovered state: one session, two attached
// observations (Watch + HAE), Watch still selected, and the Watch stage
// timeline intact.
func assertRecoveredNight(t *testing.T, db *gorm.DB, fx duplicateNightFixture) {
	t.Helper()
	var sessionCount int64
	if err := db.Model(&models.SleepSession{}).
		Where("first_raw_file_id in ?", []uuid.UUID{fx.appleRawID, fx.haeRawID}).
		Count(&sessionCount).Error; err != nil {
		t.Fatalf("count sessions: %v", err)
	}
	if sessionCount != 1 {
		t.Fatalf("sessions for the night = %d, want 1", sessionCount)
	}
	var night models.SleepSession
	if err := db.Where("first_raw_file_id in ?", []uuid.UUID{fx.appleRawID, fx.haeRawID}).First(&night).Error; err != nil {
		t.Fatalf("load the surviving night: %v", err)
	}
	var sources []string
	if err := db.Raw(`select o.source from tb_sleep_session_observations l
join tb_sleep_observations o on o.id = l.sleep_observation_id
where l.sleep_session_id = ? order by o.source`, night.ID).Scan(&sources).Error; err != nil {
		t.Fatalf("list attached observation sources: %v", err)
	}
	if len(sources) != 2 || sources[0] != "Apple Watch" || sources[1] != "health_auto_export" {
		t.Errorf("attached observations = %v, want [Apple Watch health_auto_export]", sources)
	}
	if night.SelectedObservationID == nil || *night.SelectedObservationID != fx.watchObservationID {
		t.Errorf("selected observation = %v, want the Watch observation %s", night.SelectedObservationID, fx.watchObservationID)
	}
	if night.Source != "Apple Watch" || !night.EndedAt.Equal(fx.watchNightEnd) {
		t.Errorf("canonical night = %q ending %v, want the Watch night ending %v", night.Source, night.EndedAt, fx.watchNightEnd)
	}
	var segments []models.SleepSegment
	if err := db.Where("session_id = ?", night.ID).Order("seq").Find(&segments).Error; err != nil {
		t.Fatalf("load canonical segments: %v", err)
	}
	if len(segments) != 1 {
		t.Fatalf("canonical segments = %d, want the Watch night's 1", len(segments))
	}
	if segments[0].Stage != "core" || !segments[0].StartedAt.Equal(fx.watchStageStart) || !segments[0].EndedAt.Equal(fx.watchStageEnd) {
		t.Errorf("canonical segment = %s %s → %s, want the Watch core %s → %s",
			segments[0].Stage, segments[0].StartedAt, segments[0].EndedAt, fx.watchStageStart, fx.watchStageEnd)
	}
}
