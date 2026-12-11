//go:build integration

package httpapi

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/imagefetch"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/publicexport"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func newPublicCoverTestServer(t *testing.T, db *gorm.DB) *Server {
	t.Helper()
	return &Server{
		deps:         Dependencies{Logger: slog.New(slog.DiscardHandler), MediaService: media.NewService(db)},
		coverFetcher: imagefetch.New(t.TempDir(), imagefetch.WithDialPolicy(allowLoopback)),
	}
}

func servePublicCover(s *Server, mediaID string) *httptest.ResponseRecorder {
	router := chi.NewRouter()
	router.Get("/public/v1/media/{mediaId}/cover", s.handlePublicMediaCover)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/public/v1/media/"+mediaID+"/cover", nil))
	return rec
}

// TestIntegrationPublicMediaCover proves the archive's own cover route serves a
// published item, refuses an unpublished one, and that the export points at it
// with the versioned URL.
func TestIntegrationPublicMediaCover(t *testing.T) {
	db := openIntegrationDB(t)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetMediaTables(t, db) })

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(coverPNG)
	}))
	defer upstream.Close()
	coverURL := upstream.URL + "/cover.png"

	now := time.Now().UTC()
	publicItem := seedItem(t, db, seedWork(t, db, "book"), "book", "Published Book")
	privateItem := seedItem(t, db, seedWork(t, db, "book"), "book", "Unpublished Book")
	for _, item := range []struct {
		id     uuid.UUID
		status string
	}{{publicItem, "completed"}, {privateItem, "in_progress"}} {
		if err := db.Exec(`update tb_media_items set cover_image_url = ? where id = ?`, coverURL, item.id).Error; err != nil {
			t.Fatalf("set cover url: %v", err)
		}
		seedMediaProgress(t, db, item.id, item.status, "page", nil, nil, false, now)
	}

	server := newPublicCoverTestServer(t, db)
	publicID := ids.Encode(ids.MediaPrefix, publicItem)
	rec := servePublicCover(server, publicID)
	if rec.Code != http.StatusOK {
		t.Fatalf("published cover status = %d, want 200", rec.Code)
	}
	if cc := rec.Header().Get("Cache-Control"); !strings.Contains(cc, "immutable") {
		t.Fatalf("Cache-Control = %q, want an immutable public cover", cc)
	}
	if ct := rec.Header().Get("Content-Type"); ct != "image/png" {
		t.Fatalf("Content-Type = %q, want image/png", ct)
	}

	if rec := servePublicCover(server, ids.Encode(ids.MediaPrefix, privateItem)); rec.Code != http.StatusNotFound {
		t.Fatalf("unpublished cover status = %d, want 404", rec.Code)
	}
	if rec := servePublicCover(server, ids.Encode(ids.MediaPrefix, uuid.New())); rec.Code != http.StatusNotFound {
		t.Fatalf("unknown cover status = %d, want 404", rec.Code)
	}

	books, err := publicexport.Books(media.NewService(db), media.NewUndatedScope(time.UTC.String()))
	if err != nil {
		t.Fatalf("export books: %v", err)
	}
	exported := map[string]publicexport.Book{}
	for _, book := range books {
		exported[book.ID] = book
	}
	wantCover := "/public/v1/media/" + publicID + "/cover?v=" + imagefetch.Key(coverURL)
	if got := exported[publicID].CoverURL; got != wantCover {
		t.Fatalf("cover_url = %q, want %q", got, wantCover)
	}
	if _, present := exported[ids.Encode(ids.MediaPrefix, privateItem)]; present {
		t.Fatal("an unpublished book must not be exported")
	}
}
