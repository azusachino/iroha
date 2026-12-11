// Small job, raw-file and cache lookups used by the import service.
package imports

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/cache"
	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func (s *Service) flushCache() {
	if s.cacheClient == nil {
		return
	}
	s.logger.Info("invalidating read cache namespaces after import job completion", "change", cache.ChangeImport)
	if err := s.cacheClient.InvalidateChange(context.Background(), cache.ChangeImport); err != nil {
		s.logger.Error("failed to invalidate caches after import", "error", err)
	}
}

func (s *Service) getByUUID(id uuid.UUID) (models.ImportJob, bool, error) {
	var job models.ImportJob
	err := s.db.First(&job, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return models.ImportJob{}, false, nil
	}
	if err != nil {
		return models.ImportJob{}, false, err
	}
	return job, true, nil
}

func (s *Service) ensureRawFileExists(id uuid.UUID) error {
	var count int64
	if err := s.db.Model(&models.RawFile{}).Where("id = ?", id).Count(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return fmt.Errorf("raw_file not found")
	}
	return nil
}

func (s *Service) getRawFile(id uuid.UUID) (models.RawFile, bool, error) {
	var rawFile models.RawFile
	err := s.db.First(&rawFile, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return models.RawFile{}, false, nil
	}
	if err != nil {
		return models.RawFile{}, false, err
	}
	return rawFile, true, nil
}

func (s *Service) fail(ctx context.Context, jobID uuid.UUID, cause error) error {
	if cause == nil {
		cause = errors.New("import failed")
	}
	message := cause.Error()
	finishedAt := time.Now().UTC()
	update := func(tx *gorm.DB) error {
		return tx.Model(&models.ImportJob{}).Where("id = ?", jobID).Updates(map[string]any{
			"status":        StatusFailed,
			"error_message": &message,
			"finished_at":   &finishedAt,
		}).Error
	}
	claim, _ := jobs.ClaimFromContext(ctx)
	err := jobs.ProtectedTransaction(ctx, s.db, claim, update)
	if err != nil {
		if errors.Is(err, jobs.ErrClaimLost) {
			return jobs.ErrClaimLost
		}
		return errors.Join(cause, fmt.Errorf("record import failure: %w", err))
	}
	return cause
}
