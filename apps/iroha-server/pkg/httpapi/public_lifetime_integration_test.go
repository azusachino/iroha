//go:build integration

package httpapi

import (
	"testing"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/revisions"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/publicexport"
)

// TestIntegrationPublicLifetimes proves which clock and which revision each
// public part answers to: a past year outlives the TTL, the current year does
// not, a media change refreshes the index alone, and an activity change
// rebuilds a past year.
func TestIntegrationPublicLifetimes(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	srv := newIntegrationServer(t, db).(*Server)
	loc := serverLocation(t, srv)
	// Mid-year, so crossing the TTL does not also cross into a new year.
	now := time.Date(2026, time.June, 1, 12, 0, 0, 0, time.UTC)
	srv.now = func() time.Time { return now }
	current := now.In(loc).Year()

	// The parts and the index are told apart by when each was last built.
	built := func(year int) (time.Time, time.Time) {
		t.Helper()
		scope := publicexport.Scope{Year: year}
		if _, err := srv.publicSnapshot(t.Context(), scope, loc); err != nil {
			t.Fatalf("snapshot %d: %v", year, err)
		}
		entry := srv.publicCache.entries[scope.Key()]
		return entry.builtAt, entry.metaBuiltAt
	}
	start := now
	built(current)
	built(current - 1)

	now = now.Add(time.Minute)
	if err := revisions.Bump(db, revisions.MediaImportNamespaces...); err != nil {
		t.Fatal(err)
	}
	if parts, meta := built(current - 1); !parts.Equal(start) || !meta.Equal(now) {
		t.Fatalf("media change: parts built %v, index %v; want %v and %v", parts, meta, start, now)
	}

	now = now.Add(publicSnapshotTTL)
	if parts, _ := built(current - 1); !parts.Equal(start) {
		t.Fatalf("a past year expired: rebuilt at %v", parts)
	}
	if parts, _ := built(current); !parts.Equal(now) {
		t.Fatalf("the current year outlived its TTL: built at %v", parts)
	}

	now = now.Add(time.Minute)
	if err := revisions.Bump(db, revisions.NamespaceActivities); err != nil {
		t.Fatal(err)
	}
	if parts, _ := built(current - 1); !parts.Equal(now) {
		t.Fatalf("an activity change left a past year stale: built at %v", parts)
	}
}
