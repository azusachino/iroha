package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"time"

	connector "github.com/azusachino/iroha/apps/iroha-core/connector/v1"
	imports "github.com/azusachino/iroha/apps/iroha-imports"
	"github.com/azusachino/iroha/apps/iroha-providers/anilist"
	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-runtime/rawfiles"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/activities"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/geocode"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/publicexport"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type workerEnqueuer struct {
	service **jobs.Service
}

func (e *workerEnqueuer) EnqueueTx(tx *gorm.DB, kind string, payload any) (models.Job, error) {
	if e.service == nil || *e.service == nil {
		return models.Job{}, errors.New("job service is not initialized")
	}
	return (*e.service).EnqueueTx(tx, jobs.EnqueueInput{Kind: kind, Payload: payload})
}

type importParsePayload struct {
	ImportJobID string `json:"import_job_id"`
}

func importParseHandler(importService *imports.Service) func(context.Context, importParsePayload) error {
	return func(ctx context.Context, payload importParsePayload) error {
		if payload.ImportJobID == "" {
			return fmt.Errorf("import_job_id is required in payload")
		}
		importJobID, err := uuid.Parse(payload.ImportJobID)
		if err != nil {
			return fmt.Errorf("invalid import_job_id UUID: %w", err)
		}
		return importService.ProcessContext(ctx, importJobID)
	}
}

type mediaSyncPayload struct {
	ConnectorID string                `json:"connector_id"`
	Credentials connector.Credentials `json:"credentials"`
}

func mediaSyncHandler(runner *imports.SyncRunner, connectorID string) func(context.Context, mediaSyncPayload) error {
	return func(ctx context.Context, payload mediaSyncPayload) error {
		if payload.ConnectorID == "" {
			payload.ConnectorID = connectorID
		}
		if err := runner.Run(ctx, payload.ConnectorID, payload.Credentials); err != nil {
			return err
		}
		if payload.ConnectorID == "anilist" {
			return runner.Run(ctx, anilist.ActivityConnectorID, payload.Credentials)
		}
		return nil
	}
}

// rawFileRetention parses IROHA_RAW_RETENTION_DAYS. Zero disables purging; an
// unset or invalid value keeps the default.
func rawFileRetention(logger *slog.Logger, value string) time.Duration {
	if value == "" {
		return rawfiles.DefaultRetention
	}
	days, err := strconv.Atoi(value)
	if err != nil || days < 0 {
		logger.Warn("invalid raw retention days; using default", "value", value)
		return rawfiles.DefaultRetention
	}
	return time.Duration(days) * 24 * time.Hour
}

func rawFilePurgeHandler(logger *slog.Logger, service *rawfiles.Service, retention time.Duration) func(context.Context, struct{}) error {
	return func(ctx context.Context, _ struct{}) error {
		if retention <= 0 {
			// Purging is disabled; a manual run must not treat 0 as "everything".
			return nil
		}
		failedRetention := max(retention, rawfiles.DefaultFailedRetention)
		purged, err := service.Purge(ctx, retention, failedRetention)
		logger.Info("purged raw files", "count", purged)
		return err
	}
}

// mediaBridgeRefreshHandler re-fetches the Bangumi->MAL->AniList crosswalk
// and reloads this worker's in-memory bridge immediately afterward. It is used
// by both the weekly schedule and the manual control-room action.
func mediaBridgeRefreshHandler(db *gorm.DB, bridge *imports.ReloadableMediaRefBridge) func(context.Context, struct{}) error {
	return func(ctx context.Context, _ struct{}) error {
		if err := imports.RefreshMediaRefBridge(ctx, db); err != nil {
			return err
		}
		return bridge.Reload(db)
	}
}

// publicExportRefreshHandler regenerates the sanitized public-site snapshot
// in-process, replacing the standalone iroha-export-public CLI's scheduled
// use. publicexport.Export validates before writing and swaps outDir into
// place atomically, so any failure here — a validation error, a write
// error — surfaces as a real handler error for jobs.Service.Fail's
// retry/attempts to act on, rather than leaving a partial export in place.
func publicExportRefreshHandler(activityService *activities.Service, geocodeService *geocode.Service, outDir string, privacy bool) func(context.Context, struct{}) error {
	return func(ctx context.Context, _ struct{}) error {
		_, err := publicexport.Export(ctx, activityService, geocodeService, outDir, publicexport.ExportOptions{Privacy: privacy})
		return err
	}
}
