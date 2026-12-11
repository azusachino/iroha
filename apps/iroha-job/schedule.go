package main

import (
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"gorm.io/gorm"
)

func ensureConfiguredRawFilePurgeSchedule(db *gorm.DB, enabled bool) error {
	if err := ensureSchedule(db, jobs.KindRawFilePurge, jobs.ScheduleKindInterval, "24h"); err != nil {
		return err
	}
	return db.Model(&models.JobSchedule{}).Where("kind = ?", jobs.KindRawFilePurge).Update("enabled", enabled).Error
}

// ensureSchedule creates a schedule for kind if one doesn't already exist,
// so restarting iroha-job never inserts a duplicate tb_job_schedules row.
func ensureSchedule(db *gorm.DB, kind, scheduleKind, scheduleExpr string) error {
	var existing models.JobSchedule
	err := db.Where("kind = ?", kind).First(&existing).Error
	if err == nil {
		return nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return fmt.Errorf("check existing schedule for %s: %w", kind, err)
	}

	now := time.Now().UTC()
	svc := jobs.NewService(db, nil, nil)
	_, err = svc.CreateSchedule(jobs.ScheduleInput{
		Kind:         kind,
		ScheduleKind: scheduleKind,
		ScheduleExpr: scheduleExpr,
		NextRunAt:    &now,
		Enabled:      true,
	})
	if err != nil {
		return fmt.Errorf("create schedule for %s: %w", kind, err)
	}
	return nil
}

func ensureConfiguredMediaSchedule(db *gorm.DB, kind string, configured bool, requestedInterval string) error {
	requestedInterval = strings.TrimSpace(requestedInterval)
	if strings.EqualFold(requestedInterval, "off") || strings.EqualFold(requestedInterval, "disabled") {
		configured = false
	}
	if !configured {
		return db.Model(&models.JobSchedule{}).Where("kind = ?", kind).Update("enabled", false).Error
	}
	interval := defaultMediaSyncInterval
	if requestedInterval != "" {
		parsed, err := time.ParseDuration(requestedInterval)
		if err != nil || parsed <= 0 {
			return fmt.Errorf("invalid media sync interval %q", requestedInterval)
		}
		interval = parsed
	}
	if err := ensureSchedule(db, kind, jobs.ScheduleKindInterval, interval.String()); err != nil {
		return err
	}
	now := time.Now().UTC()
	return db.Model(&models.JobSchedule{}).Where("kind = ?", kind).Updates(map[string]any{
		"enabled":       true,
		"schedule_expr": interval.String(),
		"next_run_at":   gorm.Expr("coalesce(next_run_at, ?)", now),
		"updated_at":    now,
	}).Error
}

// mediaSyncEnabled decides whether a connector's sync schedule may run and
// says why not, once at startup. A missing credential keeps the schedule off,
// but an owner who set an explicit interval wants it on, so that case is a
// misconfiguration and logs a warning naming the missing setting (never its
// value). An explicit off interval is the owner's choice and needs no warning.
func mediaSyncEnabled(logger *slog.Logger, kind, credentialSetting, requestedInterval string, credentialSet bool) bool {
	interval := strings.TrimSpace(requestedInterval)
	if strings.EqualFold(interval, "off") || strings.EqualFold(interval, "disabled") {
		logger.Info("media sync schedule disabled by interval", "kind", kind)
		return false
	}
	if credentialSet {
		return true
	}
	if interval != "" {
		logger.Warn("media sync schedule disabled: interval is set but the credential is missing",
			"kind", kind, "missing_setting", credentialSetting)
		return false
	}
	logger.Info("media sync schedule disabled: no credential set", "kind", kind, "setting", credentialSetting)
	return false
}
