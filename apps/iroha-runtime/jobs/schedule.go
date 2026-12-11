// Recurring job schedules.
package jobs

import (
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"gorm.io/gorm"
)

func (s *Service) CreateSchedule(input ScheduleInput) (models.JobSchedule, error) {
	if input.Kind == "" {
		return models.JobSchedule{}, fmt.Errorf("job kind is required")
	}
	if input.ScheduleKind == "" {
		return models.JobSchedule{}, fmt.Errorf("schedule kind is required")
	}
	if input.ScheduleExpr == "" {
		return models.JobSchedule{}, fmt.Errorf("schedule expression is required")
	}

	payload, err := marshalPayload(input.Payload)
	if err != nil {
		return models.JobSchedule{}, err
	}

	id, err := ids.New()
	if err != nil {
		return models.JobSchedule{}, err
	}

	now := time.Now().UTC()
	schedule := models.JobSchedule{
		ID:           id,
		Kind:         input.Kind,
		Enabled:      input.Enabled,
		ScheduleKind: input.ScheduleKind,
		ScheduleExpr: input.ScheduleExpr,
		PayloadJSON:  payload,
		NextRunAt:    input.NextRunAt,
		CreatedAt:    now,
		UpdatedAt:    now,
	}
	if err := s.db.Create(&schedule).Error; err != nil {
		return models.JobSchedule{}, err
	}
	return schedule, nil
}

func (s *Service) EnqueueDueSchedules(limit int) (int, error) {
	if limit <= 0 || limit > 100 {
		limit = DefaultLimit
	}

	now := time.Now().UTC()
	var schedules []models.JobSchedule
	if err := s.db.
		Where("enabled = ? and next_run_at is not null and next_run_at <= ?", true, now).
		Order("next_run_at asc").
		Limit(limit).
		Find(&schedules).Error; err != nil {
		return 0, err
	}

	enqueued := 0
	for _, schedule := range schedules {
		claimed, err := s.enqueueSchedule(schedule, now)
		if err != nil {
			return enqueued, err
		}
		if claimed {
			enqueued++
		}
	}
	return enqueued, nil
}

func (s *Service) enqueueSchedule(schedule models.JobSchedule, now time.Time) (bool, error) {
	claimed := false
	err := s.db.Transaction(func(tx *gorm.DB) error {
		nextRunAt, enabled, err := nextScheduleRun(schedule, now)
		if err != nil {
			return err
		}
		updates := map[string]any{
			"last_run_at": &now,
			"next_run_at": nextRunAt,
			"enabled":     enabled,
			"updated_at":  now,
		}
		result := tx.Model(&models.JobSchedule{}).
			Where("id = ? and enabled = ? and next_run_at is not null and next_run_at <= ?", schedule.ID, true, now).
			Updates(updates)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return nil
		}
		claimed = true

		id, err := ids.New()
		if err != nil {
			return err
		}

		job := models.Job{
			ID:          id,
			Kind:        schedule.Kind,
			Status:      StatusQueued,
			PayloadJSON: schedule.PayloadJSON,
			MaxAttempts: DefaultMaxAttempts,
			RunAfter:    now,
			CreatedAt:   now,
			UpdatedAt:   now,
		}
		if err := tx.Create(&job).Error; err != nil {
			return err
		}
		return nil
	})
	return claimed, err
}

func nextScheduleRun(schedule models.JobSchedule, now time.Time) (*time.Time, bool, error) {
	switch schedule.ScheduleKind {
	case ScheduleKindManual:
		return nil, false, nil
	case ScheduleKindInterval:
		interval, err := time.ParseDuration(schedule.ScheduleExpr)
		if err != nil {
			return nil, schedule.Enabled, err
		}
		next := now.Add(interval)
		return &next, schedule.Enabled, nil
	default:
		return nil, schedule.Enabled, fmt.Errorf("unsupported schedule kind: %s", schedule.ScheduleKind)
	}
}
