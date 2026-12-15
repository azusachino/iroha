//go:build integration

package imports

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	coreimports "github.com/azusachino/iroha/apps/iroha-core/imports"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	provider "github.com/azusachino/iroha/apps/iroha-core/provider/v1"
	"github.com/azusachino/iroha/apps/iroha-providers/parsers"
	providerregistry "github.com/azusachino/iroha/apps/iroha-providers/registry"
	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-runtime/rawfiles"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func TestIntegrationHealthAutoExportReplayAndBoundedReplacement(t *testing.T) {
	db := openImportsIntegrationDB(t)
	fixturePath := filepath.Join("..", "iroha-providers", "parsers", "testdata", "health_auto_export.json")
	body, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatalf("read hae fixture: %v", err)
	}

	partialBody := []byte(`{
  "data": {
    "metrics": [
      {
        "name": "step_count",
        "units": "count",
        "data": [
          {
            "date": "2026-09-21 09:00:00 +0900",
            "qty": 500,
            "source": "Apple Watch"
          }
        ]
      },
      {
        "name": "active_energy",
        "units": "kcal",
        "data": [{"date": "2026-09-21 00:00:00 +0900", "qty": 400}]
      },
      {
        "name": "apple_exercise_time",
        "units": "min",
        "data": [{"date": "2026-09-21 00:00:00 +0900", "qty": 30}]
      },
      {
        "name": "apple_stand_hour",
        "units": "count",
        "data": [{"date": "2026-09-21 00:00:00 +0900", "qty": 10}]
      },
      {
        "name": "time_in_daylight",
        "units": "min",
        "data": [{"date": "2026-09-21 00:00:00 +0900", "qty": 20}]
      }
    ],
    "workouts": []
  }
}`)

	instanceID := uuid.New()
	now := time.Now().UTC()
	sourceKey := "iphone-hae:primary:" + instanceID.String()

	queueIDs := make([]uuid.UUID, 0, 3)
	if err := db.Create(&models.SourceInstance{ID: instanceID, Provider: "health_auto_export", InstanceKey: sourceKey, CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("create source instance: %v", err)
	}
	cleanup := make([]uuid.UUID, 0, 2)
	t.Cleanup(func() {
		for _, queueID := range queueIDs {
			_ = db.Exec("delete from tb_jobs where id = ?", queueID).Error
		}
		_ = db.Exec("delete from tb_source_coverage_assertions where source_instance_id = ?", instanceID).Error
		_ = db.Exec("delete from tb_source_observation_receipts where source_instance_id = ?", instanceID).Error
		_ = db.Exec("update tb_activities set selected_observation_id = null where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("update tb_sleep_sessions set selected_observation_id = null where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("update tb_daily_summaries set selected_observation_id = null where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("update tb_daily_metrics set selected_observation_id = null where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_activities where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_sleep_sessions where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_daily_summaries where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_daily_metrics where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_source_observations where source_instance_id = ?", instanceID).Error
		_ = db.Exec("delete from tb_import_snapshots where raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_import_jobs where raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_source_receipts where source_instance_id = ?", instanceID).Error
		_ = db.Exec("delete from tb_raw_files where id in ?", cleanup).Error
		_ = db.Exec("delete from tb_source_instances where id = ?", instanceID).Error
	})

	service := NewServiceWithRegistry(db, nil, DefaultParserVersion, nil, nil, mustProviderRegistry(t))
	firstRawID, firstImportID, firstQueueID := createHaeEvidence(t, db, body, instanceID, now)
	cleanup = append(cleanup, firstRawID)
	queueIDs = append(queueIDs, firstQueueID)
	processHaeJob(t, service, db, firstImportID, firstQueueID)

	var observationCount int64
	if err := db.Model(&models.SourceObservation{}).Where("source_instance_id = ? and source_kind = ?", instanceID, "activity").Count(&observationCount).Error; err != nil {
		t.Fatalf("count first observation: %v", err)
	}
	if observationCount != 1 {
		t.Fatalf("activity observations after first import = %d, want 1", observationCount)
	}

	// The HAE fixture names the workout "Outdoor Run": the taxonomy owns the
	// canonical title and records it as a system label on both the canonical
	// activity and its observation.
	var importedActivity models.Activity
	if err := db.First(&importedActivity, "first_raw_file_id = ?", firstRawID).Error; err != nil {
		t.Fatalf("load imported activity: %v", err)
	}
	if importedActivity.Title != "Outdoor Run" || importedActivity.SportType != "run" {
		t.Errorf("imported activity = %q/%q, want Outdoor Run/run", importedActivity.Title, importedActivity.SportType)
	}
	if importedActivity.TitleOrigin != observations.TitleOriginSystem {
		t.Errorf("imported activity title origin = %q, want %q", importedActivity.TitleOrigin, observations.TitleOriginSystem)
	}
	var importedObservation models.ActivityObservation
	if err := db.First(&importedObservation, "activity_id = ?", importedActivity.ID).Error; err != nil {
		t.Fatalf("load activity observation: %v", err)
	}
	if importedObservation.TitleOrigin != observations.TitleOriginSystem {
		t.Errorf("imported observation title origin = %q, want %q", importedObservation.TitleOrigin, observations.TitleOriginSystem)
	}
	// Restoring the selected observation copies the title's provenance, so a
	// locally edited canonical row cannot keep a stale "custom" claim.
	if err := db.Model(&models.Activity{}).Where("id = ?", importedActivity.ID).Updates(map[string]any{
		"title": "hand-edited", "title_origin": observations.TitleOriginCustom,
	}).Error; err != nil {
		t.Fatalf("simulate edited activity: %v", err)
	}
	if err := restoreSelectedActivity(db, importedActivity.ID); err != nil {
		t.Fatalf("restore selected activity: %v", err)
	}
	var restoredActivity models.Activity
	if err := db.First(&restoredActivity, "id = ?", importedActivity.ID).Error; err != nil {
		t.Fatalf("load restored activity: %v", err)
	}
	if restoredActivity.Title != "Outdoor Run" || restoredActivity.TitleOrigin != observations.TitleOriginSystem {
		t.Errorf("restored activity = %q/%q, want Outdoor Run/%q",
			restoredActivity.Title, restoredActivity.TitleOrigin, observations.TitleOriginSystem)
	}
	var sourceSegments int64
	if err := db.Raw(`select count(*) from tb_sleep_observation_segments seg
join tb_source_observations o on o.id = seg.sleep_observation_id
where o.source_instance_id = ?`, instanceID).Scan(&sourceSegments).Error; err != nil {
		t.Fatalf("count source sleep segments: %v", err)
	}
	if sourceSegments != 2 {
		t.Fatalf("source sleep segments = %d, want 2", sourceSegments)
	}

	var coverageCount int64
	if err := db.Model(&models.SourceCoverageAssertion{}).Where("source_instance_id = ?", instanceID).Count(&coverageCount).Error; err != nil {
		t.Fatalf("count first coverage: %v", err)
	}
	if coverageCount != 1 {
		t.Fatalf("coverage assertions after first import = %d, want 1", coverageCount)
	}
	var firstCoverage models.SourceCoverageAssertion
	if err := db.Where("source_receipt_id in (?)", db.Model(&models.SourceReceipt{}).Select("id").Where("raw_file_id = ?", firstRawID)).First(&firstCoverage).Error; err != nil {
		t.Fatalf("load first HAE coverage: %v", err)
	}
	if firstCoverage.Completeness != "unknown" {
		t.Fatalf("coverage completeness = %q, want unknown for a bounded supported payload", firstCoverage.Completeness)
	}
	var firstScope struct {
		Observed map[string]int `json:"observed_metrics"`
	}
	if err := json.Unmarshal(firstCoverage.ScopeJSON, &firstScope); err != nil {
		t.Fatalf("decode first coverage scope: %v", err)
	}
	if firstScope.Observed["step_count"] != 2 || firstScope.Observed["sleep_analysis"] != 3 {
		t.Errorf("observed metric inventory = %v", firstScope.Observed)
	}

	duplicateImportID, duplicateQueueID := createImportReplay(t, db, firstRawID, coreimports.KindHealthAutoExport, now.Add(time.Minute))
	queueIDs = append(queueIDs, duplicateQueueID)
	processHaeJob(t, service, db, duplicateImportID, duplicateQueueID)
	if err := db.Model(&models.SourceCoverageAssertion{}).Where("source_instance_id = ?", instanceID).Count(&coverageCount).Error; err != nil {
		t.Fatalf("count duplicate coverage: %v", err)
	}
	if coverageCount != 1 {
		t.Fatalf("coverage assertions after duplicate replay = %d, want 1", coverageCount)
	}

	// A full Apple Health export already wrote this day's rings with goals.
	ringDay := time.Date(2026, 9, 21, 0, 0, 0, 0, time.UTC)
	summaryID := uuid.New()
	if err := db.Create(&models.DailySummary{ID: summaryID, Day: ringDay, MoveKcal: 350, MoveGoalKcal: 500, ExerciseMin: 20, ExerciseGoalMin: 30, StandHours: 9, StandGoalHours: 12, Source: "apple_health_export", FirstRawFileID: firstRawID, CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("seed export daily summary: %v", err)
	}

	partialRawID, partialImportID, partialQueueID := createHaeEvidence(t, db, partialBody, instanceID, now.Add(2*time.Minute))
	cleanup = append(cleanup, partialRawID)
	queueIDs = append(queueIDs, partialQueueID)
	processHaeJob(t, service, db, partialImportID, partialQueueID)
	if err := db.Model(&models.SourceObservation{}).Where("source_instance_id = ? and source_kind = ?", instanceID, "activity").Count(&observationCount).Error; err != nil {
		t.Fatalf("count partial observation: %v", err)
	}
	// Bounded replacement: older activity observation remains preserved!
	if observationCount != 1 {
		t.Fatalf("activity observations after partial import = %d, want 1", observationCount)
	}
	if err := db.Model(&models.SourceCoverageAssertion{}).Where("source_instance_id = ?", instanceID).Count(&coverageCount).Error; err != nil {
		t.Fatalf("count partial coverage: %v", err)
	}
	if coverageCount != 2 {
		t.Fatalf("coverage assertions after partial import = %d, want 2", coverageCount)
	}
	assertRing := func(stage string) {
		t.Helper()
		var got models.DailySummary
		if err := db.First(&got, "id = ?", summaryID).Error; err != nil {
			t.Fatalf("%s: load daily summary: %v", stage, err)
		}
		if got.MoveKcal != 400 || got.ExerciseMin != 30 || got.StandHours != 10 {
			t.Errorf("%s: summary = move %.0f, exercise %.0f, stand %.0f; want HAE's 400, 30, 10", stage, got.MoveKcal, got.ExerciseMin, got.StandHours)
		}
		if got.MoveGoalKcal != 500 || got.ExerciseGoalMin != 30 || got.StandGoalHours != 12 {
			t.Errorf("%s: goals = %.0f, %.0f, %.0f; want the export's 500, 30, 12", stage, got.MoveGoalKcal, got.ExerciseGoalMin, got.StandGoalHours)
		}
	}
	assertRing("after HAE import")
	// Reprocessing restores the canonical row from its selected HAE observation.
	if err := restoreSelectedDailySummary(db, summaryID); err != nil {
		t.Fatalf("restore selected daily summary: %v", err)
	}
	assertRing("after restore")
	var partialCoverage models.SourceCoverageAssertion
	if err := db.Where("source_instance_id = ?", instanceID).Order("recorded_at desc").First(&partialCoverage).Error; err != nil {
		t.Fatalf("load partial HAE coverage: %v", err)
	}
	if partialCoverage.Completeness != "partial" {
		t.Fatalf("coverage completeness = %q, want partial", partialCoverage.Completeness)
	}
	var scope struct {
		Observed    map[string]int `json:"observed_metrics"`
		Unsupported map[string]int `json:"unsupported_metrics"`
	}
	if err := json.Unmarshal(partialCoverage.ScopeJSON, &scope); err != nil {
		t.Fatalf("decode coverage scope: %v", err)
	}
	if scope.Observed["active_energy"] != 1 || scope.Unsupported["time_in_daylight"] != 1 {
		t.Errorf("coverage scope observed=%v unsupported=%v", scope.Observed, scope.Unsupported)
	}
}

// An HAE upload sends no point for a metric with no samples that day. A day the
// payload covers only partly must keep the ring value a full export already
// stored, and a day with nothing stored gets the sent values plus zero for the
// omitted one. Reprocessing the same payload keeps the stored value too.
func TestIntegrationHealthAutoExportKeepsStoredRingValueForMissingMetric(t *testing.T) {
	db := openImportsIntegrationDB(t)
	now := time.Now().UTC()
	service := NewServiceWithRegistry(db, nil, DefaultParserVersion, nil, nil, mustProviderRegistry(t))
	exportDay := time.Date(2026, 11, 21, 0, 0, 0, 0, time.UTC)
	freshDay := time.Date(2026, 11, 22, 0, 0, 0, 0, time.UTC)

	// Move and stand points only: no apple_exercise_time for either day.
	haeBody := []byte(`{"data":{"metrics":[
		{"name":"active_energy","units":"kcal","data":[
			{"date":"2026-11-21 00:00:00 +0900","qty":420},
			{"date":"2026-11-22 00:00:00 +0900","qty":380}]},
		{"name":"apple_stand_hour","units":"count","data":[
			{"date":"2026-11-21 00:00:00 +0900","qty":8},
			{"date":"2026-11-22 00:00:00 +0900","qty":11}]}
	]}}`)

	haeInstanceID := uuid.New()
	if err := db.Create(&models.SourceInstance{ID: haeInstanceID, Provider: "health_auto_export", InstanceKey: "iphone-hae:ring2:" + haeInstanceID.String(), CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("create hae source instance: %v", err)
	}
	exportRawID, exportInstanceID, _, _, exportSnapshotID := createDailySummaryEvidence(t, db, "ring2-export", coreimports.KindAppleHealthExport, now)

	queueIDs := make([]uuid.UUID, 0, 1)
	rawIDs := []uuid.UUID{exportRawID}
	instanceIDs := []uuid.UUID{haeInstanceID, exportInstanceID}
	t.Cleanup(func() {
		for _, queueID := range queueIDs {
			_ = db.Exec("delete from tb_jobs where id = ?", queueID).Error
		}
		_ = db.Exec("update tb_daily_summaries set selected_observation_id = null where day in ?", []time.Time{exportDay, freshDay}).Error
		_ = db.Exec("delete from tb_daily_summaries where day in ?", []time.Time{exportDay, freshDay}).Error
		_ = db.Exec("delete from tb_source_coverage_assertions where source_instance_id in ?", instanceIDs).Error
		_ = db.Exec("delete from tb_source_observation_receipts where source_instance_id in ?", instanceIDs).Error
		_ = db.Exec("delete from tb_source_observations where raw_file_id in ?", rawIDs).Error
		_ = db.Exec("delete from tb_import_snapshots where raw_file_id in ?", rawIDs).Error
		_ = db.Exec("delete from tb_import_jobs where raw_file_id in ?", rawIDs).Error
		_ = db.Exec("delete from tb_source_receipts where raw_file_id in ?", rawIDs).Error
		_ = db.Exec("delete from tb_source_instances where id in ?", instanceIDs).Error
		_ = db.Exec("delete from tb_raw_files where id in ?", rawIDs).Error
	})

	persist := func(rawFileID, snapshotID uuid.UUID, summary observations.DailySummary, reprocess bool) {
		t.Helper()
		if err := db.Transaction(func(tx *gorm.DB) error {
			return service.persistDailySummary(tx, models.RawFile{ID: rawFileID}, summary, snapshotID, reprocess)
		}); err != nil {
			t.Fatalf("persist daily summary: %v", err)
		}
	}
	// A full Apple Health export stored this day's ring, 30 exercise minutes included.
	persist(exportRawID, exportSnapshotID, observations.DailySummary{
		Day: exportDay, MoveKcal: 300, MoveGoalKcal: 500, ExerciseMin: 30, ExerciseGoalMin: 40, StandHours: 10, StandGoalHours: 12, Source: "Apple Watch",
	}, false)

	haeRawID, haeImportID, haeQueueID := createHaeEvidence(t, db, haeBody, haeInstanceID, now.Add(time.Minute))
	queueIDs = append(queueIDs, haeQueueID)
	rawIDs = append(rawIDs, haeRawID)
	processHaeJob(t, service, db, haeImportID, haeQueueID)

	assertRing := func(stage string, day time.Time, wantMove, wantExercise, wantStand float64) {
		t.Helper()
		var got models.DailySummary
		if err := db.First(&got, "day = ?", day).Error; err != nil {
			t.Fatalf("%s: load %s daily summary: %v", stage, day.Format("2006-01-02"), err)
		}
		if got.MoveKcal != wantMove || got.ExerciseMin != wantExercise || got.StandHours != wantStand {
			t.Errorf("%s: %s ring = move %.0f, exercise %.0f, stand %.0f; want %.0f, %.0f, %.0f",
				stage, day.Format("2006-01-02"), got.MoveKcal, got.ExerciseMin, got.StandHours, wantMove, wantExercise, wantStand)
		}
	}
	// HAE replaced move and stand; exercise had no point, so the export's 30 stays.
	assertRing("after HAE import", exportDay, 420, 30, 8)
	// Nothing was stored for this day, so the omitted metric starts at zero.
	assertRing("after HAE import", freshDay, 380, 0, 11)
	var exportRow models.DailySummary
	if err := db.First(&exportRow, "day = ?", exportDay).Error; err != nil {
		t.Fatalf("load export day summary: %v", err)
	}
	if exportRow.MoveGoalKcal != 500 || exportRow.ExerciseGoalMin != 40 || exportRow.StandGoalHours != 12 {
		t.Errorf("goals after HAE import = %.0f, %.0f, %.0f; want the export's 500, 40, 12",
			exportRow.MoveGoalKcal, exportRow.ExerciseGoalMin, exportRow.StandGoalHours)
	}

	// Reprocessing the same HAE payload keeps the export's exercise minutes.
	path := filepath.Join(t.TempDir(), "health-auto-export.json")
	if err := os.WriteFile(path, haeBody, 0o600); err != nil {
		t.Fatalf("write hae body: %v", err)
	}
	reprocessed, err := parsers.ParseHealthAutoExport(path, "hash", time.UTC)
	if err != nil {
		t.Fatalf("parse hae body: %v", err)
	}
	reprocessSnapshotID := uuid.New()
	if err := db.Create(&models.ImportSnapshot{ID: reprocessSnapshotID, ImportJobID: haeImportID, RawFileID: haeRawID, SHA256: "ring2-reprocess", ParserVersion: "reprocess", CreatedAt: now.Add(2 * time.Minute)}).Error; err != nil {
		t.Fatalf("create reprocess snapshot: %v", err)
	}
	for _, summary := range reprocessed.Daily.Summaries {
		persist(haeRawID, reprocessSnapshotID, summary, true)
	}
	assertRing("after HAE reprocess", exportDay, 420, 30, 8)
	assertRing("after HAE reprocess", freshDay, 380, 0, 11)

	// The HAE observation stores the metric the payload omitted as NULL, so a
	// restore from it keeps the canonical value instead of writing 0.
	var selectedRing struct {
		MoveKcal    *float64
		ExerciseMin *float64
		StandHours  *float64
	}
	if err := db.Table("tb_daily_summary_observations o").
		Select("o.move_kcal, o.exercise_min, o.stand_hours").
		Joins("join tb_daily_summaries d on d.selected_observation_id = o.id").
		Where("d.day = ?", exportDay).
		Scan(&selectedRing).Error; err != nil {
		t.Fatalf("load selected observation ring: %v", err)
	}
	if selectedRing.ExerciseMin != nil {
		t.Errorf("selected observation exercise_min = %v, want NULL for the metric HAE omitted", *selectedRing.ExerciseMin)
	}
	if selectedRing.MoveKcal == nil || *selectedRing.MoveKcal != 420 || selectedRing.StandHours == nil || *selectedRing.StandHours != 8 {
		t.Errorf("selected observation ring = %v, %v, %v; want 420, NULL, 8", selectedRing.MoveKcal, selectedRing.ExerciseMin, selectedRing.StandHours)
	}

	if err := restoreSelectedDailySummary(db, exportRow.ID); err != nil {
		t.Fatalf("restore selected daily summary: %v", err)
	}
	assertRing("after restore", exportDay, 420, 30, 8)
	// The day HAE alone covers restores its zero: NULL with nothing stored is 0.
	assertRing("after restore", freshDay, 380, 0, 11)
}

// createDailySummaryEvidence stores one raw file with the source instance,
// receipt, completed import job and snapshot a daily-summary import needs.
func createDailySummaryEvidence(t *testing.T, db *gorm.DB, name, sourceKind string, createdAt time.Time) (uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID, uuid.UUID) {
	t.Helper()
	rawID := uuid.New()
	if err := db.Create(&models.RawFile{ID: rawID, SHA256: name + "-" + rawID.String(), OriginalFilename: name + ".zip", StoragePath: "/tmp/" + name + ".zip", SourceKind: sourceKind, UploadedVia: "integration", CreatedAt: createdAt}).Error; err != nil {
		t.Fatalf("create %s raw file: %v", name, err)
	}
	instanceID := uuid.New()
	if err := db.Create(&models.SourceInstance{ID: instanceID, Provider: sourceKind, InstanceKey: name + "-" + instanceID.String(), CreatedAt: createdAt, UpdatedAt: createdAt}).Error; err != nil {
		t.Fatalf("create %s source instance: %v", name, err)
	}
	receiptID := uuid.New()
	if err := db.Create(&models.SourceReceipt{ID: receiptID, SourceInstanceID: instanceID, RawFileID: rawID, SourceKind: sourceKind, IngestionMode: "full_snapshot", ScopeJSON: []byte(`{}`), ReceivedAt: createdAt, CreatedAt: createdAt}).Error; err != nil {
		t.Fatalf("create %s source receipt: %v", name, err)
	}
	jobID := uuid.New()
	if err := db.Create(&models.ImportJob{ID: jobID, RawFileID: rawID, Status: StatusCompleted, ParserKind: sourceKind, ParserVersion: DefaultParserVersion, CreatedAt: createdAt}).Error; err != nil {
		t.Fatalf("create %s import job: %v", name, err)
	}
	snapshotID := uuid.New()
	if err := db.Create(&models.ImportSnapshot{ID: snapshotID, ImportJobID: jobID, RawFileID: rawID, SHA256: name + "-snapshot", ParserVersion: DefaultParserVersion, CreatedAt: createdAt}).Error; err != nil {
		t.Fatalf("create %s import snapshot: %v", name, err)
	}
	return rawID, instanceID, receiptID, jobID, snapshotID
}

func mustProviderRegistry(t *testing.T) *provider.Registry {
	t.Helper()
	registry, err := providerregistry.New()
	if err != nil {
		t.Fatalf("build provider registry: %v", err)
	}
	return registry
}

func createHaeEvidence(t *testing.T, db *gorm.DB, body []byte, instanceID uuid.UUID, observedAt time.Time) (uuid.UUID, uuid.UUID, uuid.UUID) {
	t.Helper()
	rawID := uuid.New()
	hash := sha256.Sum256(body)
	storagePath := filepath.Join(t.TempDir(), "health-auto-export.json")
	if err := os.WriteFile(storagePath, body, 0o600); err != nil {
		t.Fatalf("write hae body: %v", err)
	}
	if err := db.Create(&models.RawFile{ID: rawID, SHA256: hex.EncodeToString(hash[:]), OriginalFilename: "health-auto-export.json", ContentType: "application/json", SizeBytes: int64(len(body)), StoragePath: storagePath, SourceKind: coreimports.KindHealthAutoExport, UploadedVia: "connector", ObservedAt: &observedAt, CreatedAt: observedAt}).Error; err != nil {
		t.Fatalf("create raw file: %v", err)
	}
	receiptID := uuid.New()
	if err := db.Create(&models.SourceReceipt{ID: receiptID, SourceInstanceID: instanceID, RawFileID: rawID, SourceKind: coreimports.KindHealthAutoExport, IngestionMode: rawfiles.IngestionModeBoundedReplacement, ScopeJSON: []byte(`{}`), ObservedAt: &observedAt, ReceivedAt: observedAt, CreatedAt: observedAt}).Error; err != nil {
		t.Fatalf("create source receipt: %v", err)
	}
	importID, queueID := createImportReplay(t, db, rawID, coreimports.KindHealthAutoExport, observedAt)
	return rawID, importID, queueID
}

func createImportReplay(t *testing.T, db *gorm.DB, rawID uuid.UUID, parserKind string, createdAt time.Time) (uuid.UUID, uuid.UUID) {
	t.Helper()
	importID := uuid.New()
	queueID := uuid.New()
	if err := db.Create(&models.ImportJob{ID: importID, RawFileID: rawID, Status: StatusQueued, ParserKind: parserKind, ParserVersion: DefaultParserVersion, CreatedAt: createdAt}).Error; err != nil {
		t.Fatalf("create import job: %v", err)
	}
	worker := "hae-integration"
	if err := db.Create(&models.Job{ID: queueID, Kind: jobs.KindAppleImportParse, Status: jobs.StatusRunning, PayloadJSON: []byte(`{}`), Attempts: 1, MaxAttempts: 3, RunAfter: createdAt, LockedBy: &worker, LockedAt: &createdAt, CreatedAt: createdAt, UpdatedAt: createdAt}).Error; err != nil {
		t.Fatalf("create queue job: %v", err)
	}
	return importID, queueID
}

func processHaeJob(t *testing.T, service *Service, db *gorm.DB, importID, queueID uuid.UUID) {
	t.Helper()
	ctx := jobs.WithClaim(context.Background(), jobs.Claim{JobID: queueID, WorkerID: "hae-integration", Attempt: 1})
	if err := service.ProcessContext(ctx, importID); err != nil {
		t.Fatalf("process hae import: %v", err)
	}
	var job models.ImportJob
	if err := db.First(&job, "id = ?", importID).Error; err != nil {
		t.Fatalf("load import job: %v", err)
	}
	if job.Status != StatusCompleted {
		t.Fatalf("import status = %q, want completed", job.Status)
	}
}

// A later HAE push for the same night (same start, later end) must extend the
// night, not leave a second canonical session behind (slice 69).
func TestIntegrationHealthAutoExportLaterPushSameNightKeepsOneSession(t *testing.T) {
	db := openImportsIntegrationDB(t)
	instanceID := uuid.New()
	now := time.Now().UTC()
	if err := db.Create(&models.SourceInstance{ID: instanceID, Provider: "health_auto_export", InstanceKey: "iphone-hae:nap:" + instanceID.String(), CreatedAt: now, UpdatedAt: now}).Error; err != nil {
		t.Fatalf("create source instance: %v", err)
	}
	var cleanup []uuid.UUID
	var queueIDs []uuid.UUID
	t.Cleanup(func() {
		for _, q := range queueIDs {
			_ = db.Exec("delete from tb_jobs where id = ?", q).Error
		}
		_ = db.Exec("delete from tb_source_coverage_assertions where source_instance_id = ?", instanceID).Error
		_ = db.Exec("delete from tb_source_observation_receipts where source_instance_id = ?", instanceID).Error
		_ = db.Exec("update tb_sleep_sessions set selected_observation_id = null where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_sleep_sessions where first_raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_source_observations where source_instance_id = ?", instanceID).Error
		_ = db.Exec("delete from tb_import_snapshots where raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_import_jobs where raw_file_id in ?", cleanup).Error
		_ = db.Exec("delete from tb_source_receipts where source_instance_id = ?", instanceID).Error
		_ = db.Exec("delete from tb_raw_files where id in ?", cleanup).Error
		_ = db.Exec("delete from tb_source_instances where id = ?", instanceID).Error
	})
	push := func(end string, asleep string) {
		body := []byte(`{"data":{"metrics":[{"name":"sleep_analysis","units":"hr","data":[
			{"sleepStart":"2031-03-11 23:56:00 +0800","sleepEnd":"` + end + `","asleep":0,"totalSleep":` + asleep + `,"core":4,"deep":0.7,"rem":2,"awake":0.1}]}]}}`)
		service := NewServiceWithRegistry(db, nil, DefaultParserVersion, nil, nil, mustProviderRegistry(t))
		rawID, importID, queueID := createHaeEvidence(t, db, body, instanceID, time.Now().UTC())
		cleanup = append(cleanup, rawID)
		queueIDs = append(queueIDs, queueID)
		processHaeJob(t, service, db, importID, queueID)
	}
	push("2031-03-12 05:59:00 +0800", "5.9")
	push("2031-03-12 06:56:00 +0800", "6.85")

	var sessions int64
	if err := db.Raw(`select count(*) from tb_sleep_sessions where first_raw_file_id in ?`, cleanup).Scan(&sessions).Error; err != nil {
		t.Fatalf("count sessions: %v", err)
	}
	if sessions != 1 {
		t.Errorf("canonical sleep sessions for one night = %d, want 1", sessions)
	}
}
