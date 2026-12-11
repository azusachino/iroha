// Cache reads and generation-checked writes.
package cache

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"reflect"
	"time"
)

// GetOrLoad implements cache-aside lookup. Cache misses, decode failures, and
// backend errors call loader. Matching namespace/generation/key loads share a
// flight within this Client; canceled waiters return without canceling its owner.
func GetOrLoad[T any](ctx context.Context, c *Client, namespace, key string, ttl time.Duration, loader func() (T, error)) (T, error) {
	value, generation, ok := GetWithGeneration[T](ctx, c, namespace, key)
	if ok {
		return value, nil
	}
	return GetOrLoadAtGeneration(ctx, c, namespace, key, generation, ttl, loader)
}

// GetOrLoadAtGeneration implements single-flight loading for an observed miss at a known generation.
// It bypasses repeating the initial GetWithGeneration lookup while retaining the post-flight recheck.
func GetOrLoadAtGeneration[T any](ctx context.Context, c *Client, namespace, key string, generation int64, ttl time.Duration, loader func() (T, error)) (T, error) {
	if c == nil || c.store == nil {
		return loader()
	}

	fk := flightKey{
		namespace:  namespace,
		key:        key,
		generation: generation,
		typeID:     reflect.TypeOf((*T)(nil)).Elem(),
	}
	c.flightMu.Lock()
	if flight, ok := c.flights[fk]; ok {
		c.flightMu.Unlock()
		select {
		case <-flight.done:
			value, ok := flight.value.(T)
			if !ok {
				var zero T
				return zero, flight.err
			}
			return value, flight.err
		case <-ctx.Done():
			var zero T
			return zero, ctx.Err()
		}
	}
	flight := &cacheFlight{done: make(chan struct{}), err: errors.New("cache loader did not complete")}
	c.flights[fk] = flight
	c.flightMu.Unlock()
	// Release waiters even when the loader panics; the owner still propagates
	// its panic to the HTTP recovery middleware.
	defer func() {
		c.flightMu.Lock()
		delete(c.flights, fk)
		close(flight.done)
		c.flightMu.Unlock()
	}()

	// Another flight may have populated the cache between our miss and lock.
	if cached, _, found := GetWithGeneration[T](ctx, c, namespace, key); found {
		flight.value, flight.err = cached, nil
		return cached, nil
	}
	value, err := loader()
	if err == nil {
		setCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		SetAtGeneration(setCtx, c, namespace, key, generation, ttl, value)
	}
	flight.value = value
	flight.err = err
	if err != nil {
		var zero T
		return zero, err
	}
	return value, nil
}

// Get returns a decoded cache value and whether it was found. Backend errors
// and decode failures are treated as misses.
func Get[T any](ctx context.Context, c *Client, namespace, key string) (T, bool) {
	var zero T
	if c == nil || c.store == nil {
		return zero, false
	}

	raw, found, err := c.store.Get(ctx, namespace, key)
	if err != nil {
		slog.Warn("cache get failed", "namespace", namespace, "key", key, "error", err)
		return zero, false
	}
	if !found {
		return zero, false
	}

	var value T
	if err := json.Unmarshal(raw, &value); err != nil {
		slog.Warn("cache decode failed", "namespace", namespace, "key", key, "error", err)
		return zero, false
	}
	return value, true
}

// GetWithGeneration returns a decoded cache value, its observed namespace
// generation, and whether it was found. Stores without generation support use
// the ordinary Store contract and return generation zero.
func GetWithGeneration[T any](ctx context.Context, c *Client, namespace, key string) (T, int64, bool) {
	var zero T
	if c == nil || c.store == nil {
		return zero, 0, false
	}

	store, ok := c.store.(GenerationStore)
	if !ok {
		value, found := Get[T](ctx, c, namespace, key)
		return value, 0, found
	}

	raw, generation, found, err := store.GetWithGeneration(ctx, namespace, key)
	if err != nil {
		slog.Warn("cache get failed", "namespace", namespace, "key", key, "error", err)
		return zero, 0, false
	}
	if !found {
		return zero, generation, false
	}

	var value T
	if err := json.Unmarshal(raw, &value); err != nil {
		slog.Warn("cache decode failed", "namespace", namespace, "key", key, "error", err)
		return zero, generation, false
	}
	return value, generation, true
}

// Set best-effort populates the cache. Serialization or backend errors are
// logged and intentionally do not fail the request.
func Set[T any](ctx context.Context, c *Client, namespace, key string, ttl time.Duration, value T) {
	if c == nil || c.store == nil {
		return
	}

	raw, err := json.Marshal(value)
	if err != nil {
		slog.Warn("cache encode failed", "namespace", namespace, "key", key, "error", err)
		return
	}
	if err := c.store.Set(ctx, namespace, key, raw, ttl); err != nil {
		slog.Warn("cache set failed", "namespace", namespace, "key", key, "error", err)
	}
}

// SetAtGeneration best-effort populates the cache only when the observed
// namespace generation is still current. Stores without generation support
// fall back to the ordinary Set contract.
func SetAtGeneration[T any](ctx context.Context, c *Client, namespace, key string, generation int64, ttl time.Duration, value T) bool {
	if c == nil || c.store == nil {
		return false
	}

	raw, err := json.Marshal(value)
	if err != nil {
		slog.Warn("cache encode failed", "namespace", namespace, "key", key, "error", err)
		return false
	}
	if store, ok := c.store.(GenerationStore); ok {
		stored, err := store.SetAtGeneration(ctx, namespace, key, generation, raw, ttl)
		if err != nil {
			slog.Warn("cache conditional set failed", "namespace", namespace, "key", key, "generation", generation, "error", err)
		}
		return stored
	}
	if err := c.store.Set(ctx, namespace, key, raw, ttl); err != nil {
		slog.Warn("cache set failed", "namespace", namespace, "key", key, "error", err)
		return false
	}
	return true
}
