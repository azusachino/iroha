package httpapi

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/imagefetch"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

// privateCoverCacheControl lets a browser keep a private cover a week: the
// owner may change it, and a changed URL arrives under a new ETag.
const privateCoverCacheControl = "public, max-age=604800, stale-while-revalidate=86400"

func (s *Server) handleGetMediaCover(w http.ResponseWriter, r *http.Request) {
	id, err := ids.Decode(ids.MediaPrefix, chi.URLParam(r, "mediaId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid media id")
		return
	}
	detail, found, err := s.deps.MediaService.Get(id)
	if err != nil {
		s.deps.Logger.Error("get media cover", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to get media")
		return
	}
	if !found || strings.TrimSpace(detail.Item.CoverImageURL) == "" {
		writeError(w, http.StatusNotFound, "cover not found")
		return
	}

	s.serveCover(w, r, strings.TrimSpace(detail.Item.CoverImageURL), privateCoverCacheControl)
}

// serveCover serves the image at coverURL. The ETag is keyed by the URL, so a
// changed cover URL is fetched again.
func (s *Server) serveCover(w http.ResponseWriter, r *http.Request, coverURL, cacheControl string) {
	etag := `"` + imagefetch.Key(coverURL) + `"`
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}

	img, err := s.coverFetcher.Fetch(r.Context(), coverURL)
	switch {
	case errors.Is(err, imagefetch.ErrInvalidURL):
		writeError(w, http.StatusBadRequest, "invalid cover image url")
		return
	case err != nil:
		s.deps.Logger.Warn("fetch cover failed", "url", coverURL, "error", err)
		writeError(w, http.StatusBadGateway, "failed to fetch upstream cover")
		return
	}
	if img.CacheErr != nil {
		s.deps.Logger.Warn("cache cover failed", "url", coverURL, "error", img.CacheErr)
	}

	w.Header().Set("Content-Type", img.ContentType)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "sandbox")
	w.Header().Set("Cache-Control", cacheControl)
	w.Header().Set("ETag", etag)
	w.Header().Set("Content-Length", strconv.Itoa(len(img.Data)))
	_, _ = w.Write(img.Data)
}

func mediaCoverURL(id uuid.UUID, rawURL string) string {
	if strings.TrimSpace(rawURL) == "" {
		return ""
	}
	return fmt.Sprintf("/api/v1/media/%s/cover", ids.Encode(ids.MediaPrefix, id))
}
