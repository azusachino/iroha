// Package cache provides a backend-neutral, cache-aside store.
//
// The cache is explicitly best effort: misses and backend failures fall back
// to the caller's loader. The current Valkey implementation can be replaced by
// another Store without changing cache callers.
package cache

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/redis/go-redis/v9"
	"gorm.io/gorm"
)

const (
	BackendNone     = "none"
	BackendPostgres = "postgres"
	BackendValkey   = "valkey"
	keyPrefix       = "iroha:cache:v2:"

	NamespaceBriefing         = "read_briefing"
	NamespaceActivities       = "read_activities"
	NamespaceSleep            = "read_sleep"
	NamespaceDaily            = "read_daily"
	NamespaceMedia            = "read_media"
	NamespaceMetrics          = "read_metrics"
	NamespaceReports          = "read_reports"
	NamespaceExpenses         = "read_expenses"
	NamespaceCoverage         = "read_coverage"
	NamespacePublicSummary    = "public_summary"
	NamespacePublicActivities = "public_activities"
	NamespacePublicRoutes     = "public_routes"

	ChangeImport          ChangeKind = "import"
	ChangeMedia           ChangeKind = "media"
	ChangeExpense         ChangeKind = "expense"
	ChangeMediaResolution ChangeKind = "media_resolution"
	ChangeGeocode         ChangeKind = "geocode"
	ChangeCoverage        ChangeKind = "coverage"
)

// ChangeKind identifies a canonical write whose dependent read namespaces
// must be invalidated after the write commits.
type ChangeKind string

// KeyWithRevisionVector adds a captured primary-database revision vector to a
// cache key. Callers should build this key before both cache lookup and
// GetOrLoad so stale revisions cannot share either a response entry or a
// singleflight.
func KeyWithRevisionVector(key string, revisions map[string]int64) string {
	if len(revisions) == 0 {
		return key
	}

	names := make([]string, 0, len(revisions))
	for name := range revisions {
		if name != "" {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	if len(names) == 0 {
		return key
	}

	var builder strings.Builder
	builder.WriteString(key)
	for _, name := range names {
		// Cache keys may be persisted in PostgreSQL text columns. Keep the
		// revision delimiter printable; PostgreSQL rejects NUL bytes in text.
		builder.WriteString("|revision:")
		builder.WriteString(name)
		builder.WriteByte('=')
		builder.WriteString(strconv.FormatInt(revisions[name], 10))
	}
	return builder.String()
}

var changeNamespaces = map[ChangeKind][]string{
	ChangeImport: {
		NamespaceBriefing,
		NamespaceActivities,
		NamespaceSleep,
		NamespaceDaily,
		NamespaceMedia,
		NamespaceMetrics,
		NamespaceReports,
		NamespacePublicSummary,
		NamespacePublicActivities,
		NamespacePublicRoutes,
	},
	ChangeMedia: {
		NamespaceBriefing,
		NamespaceDaily,
		NamespaceMedia,
		NamespaceMetrics,
		NamespaceReports,
	},
	ChangeExpense: {
		NamespaceExpenses,
		NamespaceMetrics,
		NamespaceReports,
	},
	ChangeMediaResolution: {
		NamespaceMedia,
		NamespaceReports,
	},
	ChangeGeocode: {
		NamespaceActivities,
		NamespacePublicRoutes,
	},
	ChangeCoverage: {
		NamespaceCoverage,
		NamespaceBriefing,
		NamespaceMetrics,
		NamespaceReports,
	},
}

const (
	invalidationAttempts    = 3
	invalidationRetryDelay  = 25 * time.Millisecond
	DefaultCleanupBatchSize = 500
)

// Store is the backend contract for shared cache data. Namespace is a logical
// invalidation boundary, not a backend-specific key pattern.
type Store interface {
	Get(context.Context, string, string) ([]byte, bool, error)
	Set(context.Context, string, string, []byte, time.Duration) error
	InvalidateNamespace(context.Context, string) error
	Close() error
}

// GenerationStore extends Store with a compare-and-set boundary for cache
// population. A loader records the generation observed on its miss; the
// backend must skip the write if invalidation has advanced that generation
// before the loader finishes.
type GenerationStore interface {
	Store
	GetWithGeneration(context.Context, string, string) ([]byte, int64, bool, error)
	SetAtGeneration(context.Context, string, string, int64, []byte, time.Duration) (bool, error)
}

// CleanupStore provides bounded backend maintenance for disposable cache
// entries. Backends with native expiry, such as Valkey, may leave this
// optional operation as a no-op.
type CleanupStore interface {
	Cleanup(context.Context, int) (CleanupResult, error)
}

type CleanupResult struct {
	DeletedEntries int64
}

// Client is the cache facade used by application packages. It owns encoding
// and fail-open behavior; Store owns backend details.
type Client struct {
	store                Store
	flightMu             sync.Mutex
	flights              map[flightKey]*cacheFlight
	degradedMu           sync.RWMutex
	degraded             map[string]bool
	invalidationFailures atomic.Uint64
}

type flightKey struct {
	namespace  string
	key        string
	generation int64
	typeID     reflect.Type
}

type cacheFlight struct {
	done  chan struct{}
	value any
	err   error
}

// New builds a Valkey-backed Client for url. An empty or malformed URL
// disables caching rather than making cache availability a request concern.
func New(url string) *Client {
	if url == "" {
		return &Client{}
	}

	opt, err := redis.ParseURL(url)
	if err != nil {
		slog.Warn("cache disabled: invalid url", "error", err)
		return &Client{}
	}

	return NewWithStore(&valkeyStore{client: redis.NewClient(opt)})
}

// NewWithStore builds a Client around any Store implementation.
func NewWithStore(store Store) *Client {
	return &Client{store: store, flights: make(map[flightKey]*cacheFlight), degraded: make(map[string]bool)}
}

// NewBackend selects a configured cache backend. Cache data is disposable, so
// switching between backends does not require data migration.
func NewBackend(backend, valkeyURL string, db *gorm.DB) (*Client, error) {
	switch backend {
	case "", BackendPostgres:
		if db == nil {
			return nil, errors.New("postgres cache backend requires database")
		}
		return NewWithStore(NewPostgresStore(db)), nil
	case BackendValkey:
		return New(valkeyURL), nil
	case BackendNone:
		return New(""), nil
	default:
		return nil, fmt.Errorf("unsupported cache backend %q", backend)
	}
}

// Close releases the backend connection, if any.
func (c *Client) Close() error {
	if c == nil || c.store == nil {
		return nil
	}
	return c.store.Close()
}
