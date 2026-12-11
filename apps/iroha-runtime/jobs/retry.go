// Retry policy, expired-job recovery and payload encoding.
package jobs

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"gorm.io/gorm"
)

func retryDelay(attempts int) time.Duration {
	if attempts <= 1 {
		return 30 * time.Second
	}
	delay := time.Duration(attempts) * time.Minute
	if delay > 10*time.Minute {
		return 10 * time.Minute
	}
	return delay
}

type retryAfterError interface {
	RetryAfterDuration() (time.Duration, bool)
}

func retryDelayFor(cause error, attempts int) time.Duration {
	var retryAfter retryAfterError
	if errors.As(cause, &retryAfter) {
		if delay, ok := retryAfter.RetryAfterDuration(); ok {
			return delay
		}
	}
	return retryDelay(attempts)
}

func recoverExpiredJobs(tx *gorm.DB, now time.Time) error {
	leaseExpiredAt := now.Add(-DefaultLeaseTimeout)
	return tx.Exec(`
		update tb_jobs
		set status = case when attempts >= max_attempts then ? else ? end,
		    run_after = case when attempts >= max_attempts then run_after else ? end,
		    finished_at = case when attempts >= max_attempts then ? else finished_at end,
		    locked_by = null,
		    locked_at = null,
		    error_message = coalesce(error_message, 'worker lease expired'),
		    updated_at = ?
		where status = ? and locked_at is not null and locked_at <= ?
	`, StatusFailed, StatusQueued, now, now, now, StatusRunning, leaseExpiredAt).Error
}

func marshalPayload(payload any) (json.RawMessage, error) {
	if payload == nil {
		return json.RawMessage(`{}`), nil
	}
	if raw, ok := payload.(json.RawMessage); ok {
		if !json.Valid(raw) {
			return nil, fmt.Errorf("payload_json must be valid JSON")
		}
		return raw, nil
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	if string(encoded) == "null" {
		return json.RawMessage(`{}`), nil
	}
	return encoded, nil
}
