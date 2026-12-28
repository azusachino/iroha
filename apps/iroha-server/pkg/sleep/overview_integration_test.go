//go:build integration

package sleep

import (
	"testing"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
)

// TestOverviewTotalsMainSleepByWakeMonth proves the monthly totals cover every
// main sleep, not the recent slice, and leave naps out.
func TestOverviewTotalsMainSleepByWakeMonth(t *testing.T) {
	db := openSleepIntegrationDB(t)
	rawID := uuid.New()
	createdAt := time.Now().UTC()
	if err := db.Create(&models.RawFile{
		ID: rawID, SHA256: "sleep-overview-" + rawID.String(), OriginalFilename: "overview.xml",
		StoragePath: "/tmp/overview.xml", SourceKind: "apple_health_export", UploadedVia: "test", CreatedAt: createdAt,
	}).Error; err != nil {
		t.Fatalf("create raw file: %v", err)
	}
	t.Cleanup(func() { db.Exec("delete from tb_raw_files where id = ?", rawID) })

	// 1902 keeps these rows apart from anything else in the database.
	session := func(month time.Month, day, asleepS int, main bool) {
		row := models.SleepSession{
			ID: uuid.New(), WakeDate: time.Date(1902, month, day, 0, 0, 0, 0, time.UTC),
			IsMainSleep: main, AsleepS: asleepS, Source: "test", FirstRawFileID: rawID, CreatedAt: createdAt, UpdatedAt: createdAt,
		}
		if err := db.Create(&row).Error; err != nil {
			t.Fatalf("create sleep session: %v", err)
		}
		t.Cleanup(func() { db.Exec("delete from tb_sleep_sessions where id = ?", row.ID) })
	}
	session(time.January, 1, 20000, true)
	session(time.January, 2, 30000, true)
	session(time.January, 2, 1000, false)
	session(time.February, 1, 25000, true)

	overview, err := NewService(db).Overview(1)
	if err != nil {
		t.Fatalf("overview: %v", err)
	}
	got := map[string]MonthlySleep{}
	for _, month := range overview.MainSleepByMonth {
		got[month.Month] = month
	}
	if january := got["1902-01"]; january.NightCount != 2 || january.AsleepS != 50000 {
		t.Fatalf("1902-01 = %+v, want 2 nights and 50000 s", january)
	}
	if february := got["1902-02"]; february.NightCount != 1 || february.AsleepS != 25000 {
		t.Fatalf("1902-02 = %+v, want 1 night and 25000 s", february)
	}
}
