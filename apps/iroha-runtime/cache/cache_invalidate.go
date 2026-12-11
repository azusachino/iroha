// Namespace invalidation, degradation and bounded cleanup.
package cache

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
)

// InvalidateNamespace invalidates all entries in one logical namespace with a
// bounded retry policy. A persistent failure marks that namespace degraded so
// callers can bypass potentially stale cache data until a later invalidation
// succeeds.
func (c *Client) InvalidateNamespace(ctx context.Context, namespace string) error {
	if c == nil || c.store == nil {
		return nil
	}
	var err error
	attempts := 0
retry:
	for attempt := 1; attempt <= invalidationAttempts; attempt++ {
		attempts = attempt
		err = c.store.InvalidateNamespace(ctx, namespace)
		if err == nil {
			if c.setDegraded(namespace, false) {
				slog.Info("cache invalidation recovered", "namespace", namespace)
			}
			return nil
		}
		if attempt == invalidationAttempts {
			break
		}
		slog.Warn("cache invalidation failed; retrying", "namespace", namespace, "attempt", attempt, "max_attempts", invalidationAttempts, "error", err)
		select {
		case <-ctx.Done():
			err = ctx.Err()
			break retry
		case <-time.After(invalidationRetryDelay):
		}
	}

	c.invalidationFailures.Add(1)
	c.setDegraded(namespace, true)
	slog.Error("cache namespace degraded after invalidation failure", "event", "cache_invalidation_degraded", "namespace", namespace, "attempts", attempts, "failure_count", c.invalidationFailures.Load(), "error", err)
	return err
}

// InvalidateNamespaces invalidates a set of logical namespaces in order and
// returns all failures. Duplicate namespaces are processed once.
func (c *Client) InvalidateNamespaces(ctx context.Context, namespaces ...string) error {
	seen := make(map[string]struct{}, len(namespaces))
	var failures []error
	for _, namespace := range namespaces {
		if namespace == "" {
			continue
		}
		if _, ok := seen[namespace]; ok {
			continue
		}
		seen[namespace] = struct{}{}
		if err := c.InvalidateNamespace(ctx, namespace); err != nil {
			failures = append(failures, fmt.Errorf("%s: %w", namespace, err))
		}
	}
	return errors.Join(failures...)
}

// InvalidateChange applies the canonical write-to-read dependency matrix.
func (c *Client) InvalidateChange(ctx context.Context, change ChangeKind) error {
	namespaces, ok := changeNamespaces[change]
	if !ok {
		return fmt.Errorf("unsupported cache change kind %q", change)
	}
	return c.InvalidateNamespaces(ctx, namespaces...)
}

// IsDegraded reports whether a namespace must bypass cache reads.
func (c *Client) IsDegraded(namespace string) bool {
	if c == nil {
		return false
	}
	c.degradedMu.RLock()
	degraded := c.degraded[namespace]
	c.degradedMu.RUnlock()
	return degraded
}

// InvalidationFailureCount returns the number of namespace invalidation
// operations that exhausted their bounded retry budget for this client.
func (c *Client) InvalidationFailureCount() uint64 {
	if c == nil {
		return 0
	}
	return c.invalidationFailures.Load()
}

// Cleanup removes disposable cache rows when the selected backend requires
// explicit maintenance. Unsupported backends intentionally return an empty
// result because their expiry mechanism owns cleanup.
func (c *Client) Cleanup(ctx context.Context, batchSize int) (CleanupResult, error) {
	if c == nil || c.store == nil {
		return CleanupResult{}, nil
	}
	store, ok := c.store.(CleanupStore)
	if !ok {
		return CleanupResult{}, nil
	}
	return store.Cleanup(ctx, batchSize)
}

func (c *Client) setDegraded(namespace string, degraded bool) bool {
	c.degradedMu.Lock()
	if c.degraded == nil {
		c.degraded = make(map[string]bool)
	}
	degradedBefore := c.degraded[namespace]
	if degraded {
		c.degraded[namespace] = true
	} else {
		delete(c.degraded, namespace)
	}
	c.degradedMu.Unlock()
	return degradedBefore && !degraded
}
