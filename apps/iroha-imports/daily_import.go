package imports

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func dailySummarySourceKey(summary observations.DailySummary) string {
	return summary.Day.Format("2006-01-02")
}

func dailySummaryContentHash(summary observations.DailySummary) string {
	content := fmt.Sprintf(
		"%s|%.17g|%.17g|%.17g|%.17g|%.17g|%.17g|%s",
		dailySummarySourceKey(summary),
		summary.MoveKcal,
		summary.MoveGoalKcal,
		summary.ExerciseMin,
		summary.ExerciseGoalMin,
		summary.StandHours,
		summary.StandGoalHours,
		summary.Source,
	)
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:])
}

// hasDailySummaryGoals reports whether a source sent ring goals. Health Auto
// Export sends ring values only, so its summaries keep the day's existing goals
// instead of zeroing them.
func hasDailySummaryGoals(summary observations.DailySummary) bool {
	return summary.MoveGoalKcal > 0 || summary.ExerciseGoalMin > 0 || summary.StandGoalHours > 0
}

// nullableRingValue keeps a ring value the source omitted out of the observation
// as NULL, so an observation never claims a measured zero it did not measure and
// a restore can keep the canonical value instead (see restoreSelectedDailySummary).
func nullableRingValue(value float64, missing bool) *float64 {
	if missing {
		return nil
	}
	return &value
}

func dailyMetricSourceKey(metric observations.DailyMetric) string {
	return strings.Join([]string{metric.Day.Format("2006-01-02"), metric.Metric}, "|")
}

func dailyMetricContentHash(metric observations.DailyMetric) string {
	content := fmt.Sprintf("%s|%.17g|%s|%s", dailyMetricSourceKey(metric), metric.Value, metric.Unit, metric.Source)
	sum := sha256.Sum256([]byte(content))
	return hex.EncodeToString(sum[:])
}

func (s *Service) persistDailySummary(tx *gorm.DB, rawFile models.RawFile, summary observations.DailySummary, snapshotID uuid.UUID, reprocess bool) error {
	sourceKey := dailySummarySourceKey(summary)
	if sourceKey == "" {
		return fmt.Errorf("parsed daily summary missing source key")
	}
	summaryID := uuid.Nil
	var existing models.DailySummary
	result := tx.Where("day = ?", summary.Day).First(&existing)
	if result.Error == nil {
		summaryID = existing.ID
	} else if !errors.Is(result.Error, gorm.ErrRecordNotFound) {
		return result.Error
	}
	if summaryID == uuid.Nil {
		var err error
		summaryID, err = ids.New()
		if err != nil {
			return err
		}
	}
	if err := upsertDailySummary(tx, rawFile, summaryID, summary); err != nil {
		return err
	}
	if err := s.persistDailySummaryObservation(tx, rawFile, summary, summaryID, snapshotID, reprocess); err != nil {
		return err
	}
	return nil
}

// upsertDailySummary writes the canonical day. A ring value the source omitted
// keeps the stored value: zero is a measurement, absence is not.
func upsertDailySummary(tx *gorm.DB, rawFile models.RawFile, summaryID uuid.UUID, parsed observations.DailySummary) error {
	now := time.Now().UTC()
	updates := map[string]any{
		"day":        parsed.Day,
		"source":     parsed.Source,
		"updated_at": now,
	}
	// A ring value the source omitted is not a zero: keep the stored value for
	// that metric, whatever a full export or an earlier upload wrote.
	if !parsed.Missing.Move {
		updates["move_kcal"] = parsed.MoveKcal
	}
	if !parsed.Missing.Exercise {
		updates["exercise_min"] = parsed.ExerciseMin
	}
	if !parsed.Missing.Stand {
		updates["stand_hours"] = parsed.StandHours
	}
	if hasDailySummaryGoals(parsed) {
		updates["move_goal_kcal"] = parsed.MoveGoalKcal
		updates["exercise_goal_min"] = parsed.ExerciseGoalMin
		updates["stand_goal_hours"] = parsed.StandGoalHours
	}
	var existing models.DailySummary
	if err := tx.First(&existing, "id = ?", summaryID).Error; err == nil {
		return tx.Model(&models.DailySummary{}).Where("id = ?", summaryID).Updates(updates).Error
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	// A new day has no stored value to keep, so a metric the source omitted
	// starts at zero.
	return tx.Create(&models.DailySummary{
		ID:              summaryID,
		Day:             parsed.Day,
		MoveKcal:        parsed.MoveKcal,
		MoveGoalKcal:    parsed.MoveGoalKcal,
		ExerciseMin:     parsed.ExerciseMin,
		ExerciseGoalMin: parsed.ExerciseGoalMin,
		StandHours:      parsed.StandHours,
		StandGoalHours:  parsed.StandGoalHours,
		Source:          parsed.Source,
		FirstRawFileID:  rawFile.ID,
		CreatedAt:       now,
		UpdatedAt:       now,
	}).Error
}

func (s *Service) persistDailySummaryObservation(tx *gorm.DB, rawFile models.RawFile, summary observations.DailySummary, summaryID, snapshotID uuid.UUID, reprocess bool) error {
	observationID, err := upsertSourceObservation(tx, rawFile, "daily_summary", "apple_health", dailySummarySourceKey(summary), dailySummaryContentHash(summary), snapshotID)
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	row := models.DailySummaryObservation{
		ID: observationID, DailySummaryID: summaryID, Day: summary.Day,
		MoveKcal: nullableRingValue(summary.MoveKcal, summary.Missing.Move), MoveGoalKcal: summary.MoveGoalKcal,
		ExerciseMin: nullableRingValue(summary.ExerciseMin, summary.Missing.Exercise), ExerciseGoalMin: summary.ExerciseGoalMin,
		StandHours: nullableRingValue(summary.StandHours, summary.Missing.Stand), StandGoalHours: summary.StandGoalHours,
		Source: summary.Source, MatchStatus: "canonical", CreatedAt: now, UpdatedAt: now,
	}
	var existing models.DailySummaryObservation
	if err := tx.First(&existing, "id = ?", observationID).Error; errors.Is(err, gorm.ErrRecordNotFound) {
		if err := tx.Create(&row).Error; err != nil {
			return err
		}
	} else if err != nil {
		return err
	} else if err := tx.Model(&models.DailySummaryObservation{}).Where("id = ?", observationID).Updates(map[string]any{
		"daily_summary_id": summaryID, "day": summary.Day, "move_kcal": row.MoveKcal, "move_goal_kcal": summary.MoveGoalKcal,
		"exercise_min": row.ExerciseMin, "exercise_goal_min": summary.ExerciseGoalMin, "stand_hours": row.StandHours,
		"stand_goal_hours": summary.StandGoalHours, "source": summary.Source, "updated_at": now,
	}).Error; err != nil {
		return err
	}
	selected, err := selectImportedObservation(tx, "tb_daily_summaries", summaryID, observationID, reprocess)
	if err != nil {
		return err
	}
	if !selected {
		return restoreSelectedDailySummary(tx, summaryID)
	}
	return nil
}

func (s *Service) persistDailyMetric(tx *gorm.DB, rawFile models.RawFile, metric observations.DailyMetric, snapshotID uuid.UUID, reprocess bool) error {
	sourceKey := dailyMetricSourceKey(metric)
	if sourceKey == "" {
		return fmt.Errorf("parsed daily metric missing source key")
	}
	metricID := uuid.Nil
	var existing models.DailyMetric
	result := tx.Where("day = ? and metric = ?", metric.Day, metric.Metric).First(&existing)
	if result.Error == nil {
		metricID = existing.ID
	} else if !errors.Is(result.Error, gorm.ErrRecordNotFound) {
		return result.Error
	}
	if metricID == uuid.Nil {
		var err error
		metricID, err = ids.New()
		if err != nil {
			return err
		}
	}
	if err := upsertDailyMetric(tx, rawFile, metricID, metric); err != nil {
		return err
	}
	if err := s.persistDailyMetricObservation(tx, rawFile, metric, metricID, snapshotID, reprocess); err != nil {
		return err
	}
	return nil
}

func upsertDailyMetric(tx *gorm.DB, rawFile models.RawFile, metricID uuid.UUID, parsed observations.DailyMetric) error {
	now := time.Now().UTC()
	updates := map[string]any{
		"day":        parsed.Day,
		"metric":     parsed.Metric,
		"value":      parsed.Value,
		"unit":       parsed.Unit,
		"source":     parsed.Source,
		"updated_at": now,
	}
	var existing models.DailyMetric
	if err := tx.First(&existing, "id = ?", metricID).Error; err == nil {
		return tx.Model(&models.DailyMetric{}).Where("id = ?", metricID).Updates(updates).Error
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return err
	}
	return tx.Create(&models.DailyMetric{
		ID:             metricID,
		Day:            parsed.Day,
		Metric:         parsed.Metric,
		Value:          parsed.Value,
		Unit:           parsed.Unit,
		Source:         parsed.Source,
		FirstRawFileID: rawFile.ID,
		CreatedAt:      now,
		UpdatedAt:      now,
	}).Error
}

func (s *Service) persistDailyMetricObservation(tx *gorm.DB, rawFile models.RawFile, metric observations.DailyMetric, metricID, snapshotID uuid.UUID, reprocess bool) error {
	observationID, err := upsertSourceObservation(tx, rawFile, "daily_metric", "apple_health", dailyMetricSourceKey(metric), dailyMetricContentHash(metric), snapshotID)
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	row := models.DailyMetricObservation{ID: observationID, DailyMetricID: metricID, Day: metric.Day, Metric: metric.Metric, Value: metric.Value, Unit: metric.Unit, Source: metric.Source, Reducer: "source_priority", MatchStatus: "canonical", CreatedAt: now, UpdatedAt: now}
	var existing models.DailyMetricObservation
	if err := tx.First(&existing, "id = ?", observationID).Error; errors.Is(err, gorm.ErrRecordNotFound) {
		if err := tx.Create(&row).Error; err != nil {
			return err
		}
	} else if err != nil {
		return err
	} else if err := tx.Model(&models.DailyMetricObservation{}).Where("id = ?", observationID).Updates(map[string]any{
		"daily_metric_id": metricID, "day": metric.Day, "metric": metric.Metric, "value": metric.Value,
		"unit": metric.Unit, "source": metric.Source, "updated_at": now,
	}).Error; err != nil {
		return err
	}
	// Evaluate the source priority ladder: do not allow a lower-priority source
	// to overwrite a higher-priority observation.
	baseImporter := NewBaseDomainImporter("tb_daily_metrics")
	shouldSelect, err := baseImporter.ShouldSelectIncoming(tx, metricID, rawFile)
	if err != nil {
		return err
	}
	if !shouldSelect {
		return restoreSelectedDailyMetric(tx, metricID)
	}

	selected, err := baseImporter.SelectObservation(tx, metricID, observationID, reprocess)
	if err != nil {
		return err
	}
	if !selected {
		return restoreSelectedDailyMetric(tx, metricID)
	}
	return nil
}
