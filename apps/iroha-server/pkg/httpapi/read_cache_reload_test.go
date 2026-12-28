package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/azusachino/iroha/apps/iroha-runtime/cache"
)

// A forced reload must replace the stored copy in a store that checks
// generations, or the next ordinary read brings the older data back.
func TestReadCacheReloadReplacesTheStoredCopy(t *testing.T) {
	store := &generationReadCacheTestStore{current: map[string]int64{cache.NamespaceDaily: 3}}
	server := &Server{deps: Dependencies{Cache: cache.NewWithStore(store)}}
	calls := 0
	handler := server.readCache(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls++
		writeJSON(w, http.StatusOK, map[string]int{"call": calls})
	}))
	get := func(cacheControl string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, "/api/v1/daily?date=2026-01", nil)
		if cacheControl != "" {
			r.Header.Set("Cache-Control", cacheControl)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	get("")
	reloaded := get("no-cache").Body.String()
	after := get("")
	if after.Header().Get("X-Iroha-Cache") != "HIT" || after.Body.String() != reloaded {
		t.Fatalf("read after reload = %s %q, want HIT %q", after.Header().Get("X-Iroha-Cache"), after.Body.String(), reloaded)
	}
}
