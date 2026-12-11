// Reusing a prior completed import of the same raw file.
package imports

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// priorCompletedImport looks up the most recent COMPLETED import job for a
// raw file with the given sha256, excluding the current job (the raw file
// itself is deduped at upload by sha256, so this identifies prior completed
// imports of the same logical source rather than re-uploads). found is
// false if no such job exists.
func (s *Service) priorCompletedImport(jobID uuid.UUID, sha256 string) (models.ImportJob, bool, error) {
	var existing models.ImportJob
	err := s.db.
		Joins("join tb_raw_files on tb_raw_files.id = tb_import_jobs.raw_file_id").
		Where("tb_import_jobs.status = ? and tb_raw_files.sha256 = ? and tb_import_jobs.id <> ?",
			StatusCompleted, sha256, jobID).
		Order("tb_import_jobs.created_at desc").
		First(&existing).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return models.ImportJob{}, false, nil
	}
	if err != nil {
		return models.ImportJob{}, false, err
	}
	return existing, true, nil
}

// reuseCompletedImport marks jobID as completed without re-parsing or
// re-persisting anything, because a prior completed import already covers
// the same raw file sha256 at the same parser_version (dispositionSkip).
func (s *Service) reuseCompletedImport(ctx context.Context, jobID uuid.UUID, existing models.ImportJob, sourceKind string) error {
	s.logger.Info(
		"reusing prior completed import; skipping re-parse",
		"job_id", jobID.String(),
		"reused_job_id", existing.ID.String(),
		"parser_version", existing.ParserVersion,
	)

	claim, _ := jobs.ClaimFromContext(ctx)
	update := func(tx *gorm.DB) error {
		if err := tx.Exec("select pg_advisory_xact_lock(hashtext(?))", "iroha:import:"+sourceKind).Error; err != nil {
			return err
		}
		finishedAt := time.Now().UTC()
		result := tx.Model(&models.ImportJob{}).Where("id = ? and status = ?", jobID, StatusParsing).Updates(map[string]any{
			"status":      StatusCompleted,
			"finished_at": &finishedAt,
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return fmt.Errorf("import job %s cannot enter completed", jobID)
		}
		return nil
	}
	return jobs.ProtectedTransaction(ctx, s.db, claim, update)
}
