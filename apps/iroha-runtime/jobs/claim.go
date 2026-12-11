// Claiming, completing and heartbeating one job.
package jobs

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func (s *Service) ClaimNext(workerID string) (models.Job, error) {
	if workerID == "" {
		return models.Job{}, fmt.Errorf("worker id is required")
	}

	now := time.Now().UTC()
	var job models.Job
	noJobAvailable := false
	err := s.db.Transaction(func(tx *gorm.DB) error {
		if err := recoverExpiredJobs(tx, now); err != nil {
			return err
		}
		result := tx.Raw(`
			update tb_jobs
			set status = ?,
			    attempts = attempts + 1,
			    locked_by = ?,
			    locked_at = ?,
			    started_at = coalesce(started_at, ?),
			    updated_at = ?
			where id = (
				select id
				from tb_jobs
				where status = ?
				  and run_after <= ?
				  and attempts < max_attempts
				order by priority desc, run_after asc, created_at asc
				for update skip locked
				limit 1
			)
			returning *
		`, StatusRunning, workerID, now, now, now, StatusQueued, now).Scan(&job)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			noJobAvailable = true
		}
		return nil
	})
	if err != nil {
		return models.Job{}, err
	}
	if noJobAvailable {
		return models.Job{}, ErrNoJobAvailable
	}
	return job, nil
}

func (s *Service) Complete(claim Claim) error {
	now := time.Now().UTC()
	result := s.db.Model(&models.Job{}).
		Where("id = ? and status = ? and attempts = ? and locked_by = ?", claim.JobID, StatusRunning, claim.Attempt, claim.WorkerID).
		Updates(map[string]any{
			"status":        StatusCompleted,
			"finished_at":   &now,
			"locked_by":     nil,
			"locked_at":     nil,
			"updated_at":    now,
			"error_message": nil,
		})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return ErrClaimLost
	}
	return nil
}

func (s *Service) Fail(claim Claim, job models.Job, cause error) error {
	if cause == nil {
		cause = fmt.Errorf("job failed")
	}

	now := time.Now().UTC()
	message := cause.Error()
	nextStatus := StatusQueued
	updates := map[string]any{
		"locked_by":     nil,
		"locked_at":     nil,
		"updated_at":    now,
		"error_message": &message,
	}
	if job.Attempts >= job.MaxAttempts {
		nextStatus = StatusFailed
		updates["finished_at"] = &now
	} else {
		updates["run_after"] = now.Add(retryDelayFor(cause, job.Attempts))
	}
	updates["status"] = nextStatus

	result := s.db.Model(&models.Job{}).
		Where("id = ? and status = ? and attempts = ? and locked_by = ?", claim.JobID, StatusRunning, claim.Attempt, claim.WorkerID).
		Updates(updates)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return ErrClaimLost
	}
	return nil
}

func (s *Service) ProcessNext(ctx context.Context, workerID string) (models.Job, error) {
	job, err := s.ClaimNext(workerID)
	if err != nil {
		return models.Job{}, err
	}
	claim := ClaimFor(job, workerID)

	handler, ok := s.handlers[job.Kind]
	if !ok {
		err := fmt.Errorf("%w: %s", ErrUnknownJobKind, job.Kind)
		if failErr := s.Fail(claim, job, err); failErr != nil {
			return job, failErr
		}
		return job, err
	}

	workCtx, cancel := context.WithCancel(WithClaim(ctx, claim))
	defer cancel()
	claimLost := make(chan struct{})
	go s.refreshLeaseLoop(workCtx, claim, func() {
		close(claimLost)
		cancel()
	})

	if err := handler(workCtx, job); err != nil {
		select {
		case <-claimLost:
			return job, ErrClaimLost
		default:
		}
		if failErr := s.Fail(claim, job, err); failErr != nil {
			return job, failErr
		}
		return job, err
	}

	select {
	case <-claimLost:
		return job, ErrClaimLost
	default:
	}
	if err := s.Complete(claim); err != nil {
		return job, err
	}
	return job, nil
}

func (s *Service) refreshLeaseLoop(ctx context.Context, claim Claim, onLost func()) {
	ticker := time.NewTicker(DefaultLeaseTimeout / 3)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-ticker.C:
			if err := s.Heartbeat(claim, now.UTC()); err != nil {
				if errors.Is(err, ErrClaimLost) {
					onLost()
				} else {
					s.logger.Error("refresh job lease", "job_id", claim.JobID.String(), "worker", claim.WorkerID, "error", err)
				}
				return
			}
		}
	}
}

// Heartbeat refreshes a lease only for the exact claim that acquired it.
func (s *Service) Heartbeat(claim Claim, now time.Time) error {
	result := s.db.Model(&models.Job{}).
		Where("id = ? and status = ? and attempts = ? and locked_by = ?", claim.JobID, StatusRunning, claim.Attempt, claim.WorkerID).
		Updates(map[string]any{"locked_at": now.UTC(), "updated_at": now.UTC()})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return ErrClaimLost
	}
	return nil
}

// WithClaim makes a worker claim available to a handler's protected writes.
func WithClaim(ctx context.Context, claim Claim) context.Context {
	return context.WithValue(ctx, claimContextKey{}, claim)
}

// ClaimFromContext returns the claim attached by ProcessNext, if any.
func ClaimFromContext(ctx context.Context) (Claim, bool) {
	claim, ok := ctx.Value(claimContextKey{}).(Claim)
	return claim, ok
}

type claimContextKey struct{}

// ProtectedTransaction locks and checks the current job claim before allowing
// a handler to publish protected data. The caller must lock any source scope
// rows after this job row, keeping the lock order deterministic.
func ProtectedTransaction(ctx context.Context, db *gorm.DB, claim Claim, publish func(*gorm.DB) error) error {
	return db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var job models.Job
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&job, "id = ?", claim.JobID).Error; err != nil {
			return err
		}
		if !claim.matches(job) {
			return ErrClaimLost
		}
		return publish(tx)
	})
}
