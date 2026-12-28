// Publishing parsed evidence under the job claim.
package imports

import (
	"context"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-runtime/revisions"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// sleepImportLockKey serializes the sleep persistence path across source
// kinds: an HAE push and a native-export push hold different per-kind publish
// locks below, so without a shared sleep lock both could race past the
// overlap matcher and fork duplicate sessions for one night. persistSleepSession
// takes it inside that transaction, always after the per-kind lock, so every
// sleep write orders kind → sleep and no import can deadlock (#292).
const sleepImportLockKey = "iroha:sleep"

// publish holds the job claim first and then the raw-file source scope. All
// canonical writes and the import receipt completion use that order. namespaces
// are the cached reads the import makes stale.
func (s *Service) publish(ctx context.Context, jobID uuid.UUID, rawFile models.RawFile, namespaces []string, publish func(*gorm.DB) error) error {
	commit := func(tx *gorm.DB) error {
		// Source instances are introduced in Task 7. Until then, serialize
		// all publications for one provider/source kind with the same lock.
		if err := tx.Exec("select pg_advisory_xact_lock(hashtext(?))", "iroha:import:"+rawFile.SourceKind).Error; err != nil {
			return err
		}
		if err := publish(tx); err != nil {
			return err
		}
		if err := revisions.Bump(tx, namespaces...); err != nil {
			return err
		}
		finishedAt := time.Now().UTC()
		result := tx.Model(&models.ImportJob{}).
			Where("id = ? and status = ?", jobID, StatusParsing).
			Updates(map[string]any{"status": StatusCompleted, "finished_at": &finishedAt})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return fmt.Errorf("import job %s cannot enter completed", jobID)
		}
		return nil
	}
	claim, _ := jobs.ClaimFromContext(ctx)
	return jobs.ProtectedTransaction(ctx, s.db, claim, commit)
}
