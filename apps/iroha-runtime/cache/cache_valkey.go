// The Valkey backend behind Store and GenerationStore.
package cache

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"
)

type valkeyStore struct {
	client *redis.Client
}

var setAtGenerationScript = redis.NewScript(`
if redis.call("GET", KEYS[1]) ~= ARGV[1] then
	return 0
end
redis.call("SET", KEYS[2], ARGV[3], "PX", ARGV[2])
return 1
`)

func (s *valkeyStore) Get(ctx context.Context, namespace, key string) ([]byte, bool, error) {
	raw, _, found, err := s.GetWithGeneration(ctx, namespace, key)
	return raw, found, err
}

func (s *valkeyStore) GetWithGeneration(ctx context.Context, namespace, key string) ([]byte, int64, bool, error) {
	generation, err := s.generation(ctx, namespace)
	if err != nil {
		return nil, 0, false, err
	}
	raw, err := s.client.Get(ctx, namespacedKey(namespace, generation, key)).Bytes()
	if err != nil {
		if errors.Is(err, redis.Nil) {
			return nil, generation, false, nil
		}
		return nil, generation, false, err
	}
	return raw, generation, true, nil
}

func (s *valkeyStore) Set(ctx context.Context, namespace, key string, raw []byte, ttl time.Duration) error {
	generation, err := s.generation(ctx, namespace)
	if err != nil {
		return err
	}
	return s.client.Set(ctx, namespacedKey(namespace, generation, key), raw, ttl).Err()
}

func (s *valkeyStore) SetAtGeneration(ctx context.Context, namespace, key string, generation int64, raw []byte, ttl time.Duration) (bool, error) {
	if ttl <= 0 {
		return false, nil
	}
	result, err := setAtGenerationScript.Run(ctx, s.client,
		[]string{generationKey(namespace), namespacedKey(namespace, generation, key)},
		strconv.FormatInt(generation, 10), strconv.FormatInt(ttl.Milliseconds(), 10), raw,
	).Int()
	if err != nil {
		return false, err
	}
	return result == 1, nil
}

func (s *valkeyStore) InvalidateNamespace(ctx context.Context, namespace string) error {
	_, err := s.client.Incr(ctx, generationKey(namespace)).Result()
	return err
}

func (s *valkeyStore) Close() error {
	return s.client.Close()
}

func (s *valkeyStore) generation(ctx context.Context, namespace string) (int64, error) {
	key := generationKey(namespace)
	generation, err := s.client.Get(ctx, key).Int64()
	if err == nil {
		return generation, nil
	}
	if !errors.Is(err, redis.Nil) {
		return 0, err
	}
	if _, err := s.client.SetNX(ctx, key, 1, 0).Result(); err != nil {
		return 0, err
	}
	return 1, nil
}

func generationKey(namespace string) string {
	return keyPrefix + namespace + ":__generation"
}

func namespacedKey(namespace string, generation int64, key string) string {
	return keyPrefix + namespace + ":g" + fmt.Sprint(generation) + ":" + key
}
