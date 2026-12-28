// The import job's parse-and-publish sequence.
package imports

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	coreimports "github.com/azusachino/iroha/apps/iroha-core/imports"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	provider "github.com/azusachino/iroha/apps/iroha-core/provider/v1"
	"github.com/azusachino/iroha/apps/iroha-runtime/cache"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-runtime/revisions"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func (s *Service) ProcessContext(ctx context.Context, jobID uuid.UUID) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if _, ok := jobs.ClaimFromContext(ctx); !ok {
		return jobs.ErrClaimRequired
	}
	now := time.Now().UTC()
	if err := s.markParsing(ctx, jobID, now); err != nil {
		return err
	}

	job, found, err := s.getByUUID(jobID)
	if err != nil {
		return err
	}
	if !found {
		return fmt.Errorf("import job not found")
	}

	rawFile, found, err := s.getRawFile(job.RawFileID)
	if err != nil {
		return err
	}
	if !found {
		return s.fail(ctx, jobID, errors.New("raw_file not found"))
	}

	prior, priorFound, err := s.priorCompletedImport(jobID, rawFile.SHA256)
	if err != nil {
		return err
	}
	priorSameVersion := priorFound && prior.ParserVersion == job.ParserVersion
	if rawFile.PurgedAt != nil {
		// The bytes are gone: a completed import stays as it was parsed, and
		// anything else cannot be replayed.
		if priorFound {
			return s.reuseCompletedImport(ctx, jobID, prior, rawFile.SourceKind)
		}
		return s.fail(ctx, jobID, errors.New("raw file purged; re-import from the original"))
	}
	disposition := decideImportDisposition(priorSameVersion, priorFound)

	switch disposition {
	case dispositionSkip:
		return s.reuseCompletedImport(ctx, jobID, prior, rawFile.SourceKind)
	case dispositionReprocess:
		s.logger.Info(
			"reprocessing import: parser_version differs from prior completed import; replaying retained evidence",
			"job_id", jobID.String(),
			"prior_job_id", prior.ID.String(),
			"prior_parser_version", prior.ParserVersion,
			"parser_version", job.ParserVersion,
			"sha256", rawFile.SHA256,
		)
	}
	reprocess := disposition == dispositionReprocess

	adapter, ok := s.providers.GetBySourceKind(job.ParserKind)
	if !ok {
		return s.fail(ctx, jobID, fmt.Errorf("no provider adapter for source kind %q", job.ParserKind))
	}
	source := provider.Source{
		Kind:             job.ParserKind,
		OriginalFilename: rawFile.OriginalFilename,
		SHA256:           rawFile.SHA256,
		Open: func(context.Context) (io.ReadCloser, error) {
			return os.Open(rawFile.StoragePath)
		},
	}
	options := provider.ImportOptions{Timezone: s.timezone}
	var parsedMedia []observations.Media
	var parsedMediaHistory []observations.MediaHistory
	var parsed []observations.Activity
	var parsedSleep []observations.Sleep
	var parsedDailySummaries []observations.DailySummary
	var parsedDailyMetrics []observations.DailyMetric
	var parsedCoverage []provider.CoverageAssertion
	mediaImporter, mediaOK := adapter.(provider.MediaImporter)
	mediaHistoryImporter, mediaHistoryOK := adapter.(provider.MediaHistoryImporter)
	if job.ParserKind == coreimports.KindAniListActivity {
		if !mediaHistoryOK {
			return s.fail(ctx, jobID, fmt.Errorf("provider %q does not implement media history import", adapter.Descriptor().ID))
		}
		parsedMediaHistory, err = mediaHistoryImporter.ImportMediaHistory(ctx, source, options)
		if err != nil {
			return s.fail(ctx, jobID, err)
		}
	} else if mediaOK {
		parsedMedia, err = mediaImporter.ImportMedia(ctx, source, options)
		if err != nil {
			return s.fail(ctx, jobID, err)
		}
	} else if batchImporter, ok := adapter.(provider.BatchImporter); ok {
		batch, batchErr := batchImporter.ImportAll(ctx, source, options)
		if batchErr != nil {
			return s.fail(ctx, jobID, batchErr)
		}
		parsed = batch.Activities
		parsedSleep = batch.Sleep
		parsedDailySummaries = batch.Daily.Summaries
		parsedDailyMetrics = batch.Daily.Metrics
		parsedCoverage = batch.Coverage
	} else {
		activityImporter, activityOK := adapter.(provider.ActivityImporter)
		if !activityOK {
			return s.fail(ctx, jobID, fmt.Errorf("provider %q does not implement activity import", adapter.Descriptor().ID))
		}
		parsed, err = activityImporter.ImportActivities(ctx, source, options)
		if err != nil {
			return s.fail(ctx, jobID, err)
		}
		if sleepImporter, sleepOK := adapter.(provider.SleepImporter); sleepOK {
			parsedSleep, err = sleepImporter.ImportSleep(ctx, source, options)
			if err != nil {
				return s.fail(ctx, jobID, err)
			}
		}
		if dailyImporter, dailyOK := adapter.(provider.DailyImporter); dailyOK {
			daily, dailyErr := dailyImporter.ImportDaily(ctx, source, options)
			if dailyErr != nil {
				return s.fail(ctx, jobID, dailyErr)
			}
			parsedDailySummaries = daily.Summaries
			parsedDailyMetrics = daily.Metrics
		}
	}

	snapshotID, err := ids.New()
	if err != nil {
		return s.fail(ctx, jobID, err)
	}
	snapshot := models.ImportSnapshot{
		ID:            snapshotID,
		ImportJobID:   jobID,
		RawFileID:     rawFile.ID,
		SHA256:        rawFile.SHA256,
		ParserVersion: job.ParserVersion,
		CreatedAt:     time.Now().UTC(),
	}
	if rawFile.ObservedAt != nil {
		snapshot.TakenAt = rawFile.ObservedAt
	} else {
		// Manual uploads have no source-observation clock. Their ingestion
		// time is retained only as the Iroha-observed basis.
		snapshot.TakenAt = &rawFile.CreatedAt
	}

	change, namespaces := cache.ChangeImport, revisions.ImportNamespaces
	if mediaOK || job.ParserKind == coreimports.KindAniListActivity {
		change, namespaces = cache.ChangeMedia, revisions.MediaImportNamespaces
	}
	err = s.publish(ctx, jobID, rawFile, namespaces, func(tx *gorm.DB) error {
		if job.ParserKind == coreimports.KindAniListActivity {
			return s.persistMediaHistoryTx(tx, rawFile, parsedMediaHistory, snapshot)
		}
		if mediaOK {
			return s.persistMediaTx(tx, rawFile, parsedMedia, snapshot)
		}
		if err := s.persistActivitiesTx(tx, rawFile, parsed, parsedSleep, parsedDailySummaries, parsedDailyMetrics, snapshot, reprocess); err != nil {
			return err
		}
		return s.persistCoverageTx(tx, rawFile, parsedCoverage, snapshot)
	})
	if err != nil {
		return s.fail(ctx, jobID, err)
	}

	s.flushCache(change)
	return nil
}

func (s *Service) markParsing(ctx context.Context, jobID uuid.UUID, now time.Time) error {
	update := func(tx *gorm.DB) error {
		result := tx.Model(&models.ImportJob{}).
			Where("id = ? and status in ?", jobID, []string{StatusQueued, StatusFailed, StatusParsing}).
			Updates(map[string]any{
				"status":        StatusParsing,
				"started_at":    &now,
				"error_message": nil,
				"finished_at":   nil,
			})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return fmt.Errorf("import job %s cannot enter parsing", jobID)
		}
		return nil
	}
	claim, _ := jobs.ClaimFromContext(ctx)
	return jobs.ProtectedTransaction(ctx, s.db, claim, update)
}
