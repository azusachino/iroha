package httpapi

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/publicexport"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
)

const (
	// publicRateLimitPerMin bounds anonymous JSON part reads per client.
	publicRateLimitPerMin = 120
	// publicCoverRateLimitPerMin bounds anonymous cover reads per client. One
	// media panel opens dozens of covers at once and the archive opens several
	// panels, so the parts' budget rejected covers with 429 while it still had
	// room. A cover URL is versioned and immutable and its upstream fetch is
	// bounded by the finite public item set behind the imagefetch cache and
	// singleflight, so covers get their own, wider budget instead of none.
	publicCoverRateLimitPerMin = 1200
	// publicSnapshotTTL caps how long one projection is served. It is also
	// keyed on the activity revision, so a new or changed activity rebuilds
	// it at once and anonymous traffic never triggers more than that.
	publicSnapshotTTL = 24 * time.Hour
	// publicCacheControl lets browsers and the edge keep public data a day. It
	// stays on the activity detail and the covers, whose URLs are stable or
	// versioned; the year parts use publicYearCacheControl instead.
	publicCacheControl = "public, max-age=86400"
	// publicYearCacheControl makes a browser revalidate a year part before
	// using its stored copy: the projection changes on import or reprocess, and
	// the exact-byte ETag turns that revalidation into a 304 when nothing
	// changed, so a returning reader never sees a year a day out of date.
	publicYearCacheControl = "no-cache"
	// publicScopeQuery selects the calendar window one part covers. Without it
	// a part serves the current year in the server's timezone. There is no
	// "every year" value: the archive browses one year at a time, so a single
	// request can never pull the whole catalog.
	publicScopeQuery = "year"
	// publicScopeUndated selects records with no usable date. It is meaningful
	// for the media parts only.
	publicScopeUndated = "undated"
	publicScopeMinYear = 1900
	publicScopeMaxYear = 2999
)

// publicRoutes serves the anonymous, read-only public projection (ADR-0008:
// only the sanitized projection is public). It is mounted outside /api/v1
// and never sees owner sessions.
func (s *Server) publicRoutes(r chi.Router) {
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: []string{"*"},
		AllowedMethods: []string{http.MethodGet, http.MethodHead, http.MethodOptions},
		MaxAge:         300,
	}))
	// The JSON parts share one per-client budget, and only they do: a cover
	// request must not spend it. The group's middleware is chained into these
	// routes alone, so the cover route below keeps its own budget.
	r.Group(func(r chi.Router) {
		r.Use(s.limitByClient(publicRateLimitPerMin, time.Minute))
		for _, part := range []string{"summary", "activities", "routes", "books", "anime", "games", "manga", "meta"} {
			r.Get("/"+part, s.servePublic(part))
		}
		r.Get("/activities/{activityId}", s.handlePublicActivityDetail)
	})
	// Covers open dozens at a time per panel, so they carry their own budget.
	r.With(s.limitByClient(publicCoverRateLimitPerMin, time.Minute)).
		Get("/media/{mediaId}/cover", s.handlePublicMediaCover)
}

type publicRepresentation struct {
	body []byte
	etag string
}

func encodePublicSnapshot(snapshot publicexport.Snapshot) (map[string]publicRepresentation, error) {
	encoded := make(map[string]publicRepresentation)
	for part, value := range map[string]any{"summary": snapshot.Summary, "activities": snapshot.Activities, "routes": snapshot.Routes, "meta": snapshot.Meta} {
		var body bytes.Buffer
		if err := json.NewEncoder(&body).Encode(value); err != nil {
			return nil, err
		}
		encoded[part] = publicRepresentation{body: body.Bytes(), etag: fmt.Sprintf("\"%x\"", sha256.Sum256(body.Bytes()))}
	}
	return encoded, nil
}

// Keep whole-document semantics while delegating validator syntax and
// precondition precedence to net/http (ADR-0010).
type wholePublicResponse struct{ http.ResponseWriter }

func (w wholePublicResponse) WriteHeader(status int) {
	w.Header().Del("Accept-Ranges")
	if status == http.StatusPreconditionFailed {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Del("ETag")
		w.Header().Del("Content-Type")
	}
	w.ResponseWriter.WriteHeader(status)
}

func servePublicRepresentation(w http.ResponseWriter, r *http.Request, value publicRepresentation) {
	request := r.Clone(r.Context())
	request.Header.Del("Range")
	request.Header.Del("If-Range")
	for _, header := range []string{"If-Match", "If-None-Match"} {
		if fields := r.Header.Values(header); len(fields) > 0 {
			request.Header.Set(header, strings.Join(fields, ","))
		}
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", publicYearCacheControl)
	w.Header().Set("ETag", value.etag)
	http.ServeContent(wholePublicResponse{w}, request, "", time.Time{}, bytes.NewReader(value.body))
}

func (s *Server) servePublic(part string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		scope, loc, err := s.parsePublicScope(r)
		if err != nil {
			writeContractError(w, http.StatusBadRequest, "invalid_year", err.Error())
			return
		}
		if scope.Undated && !publicMediaParts[part] {
			writeContractError(w, http.StatusBadRequest, "invalid_year", "the undated scope applies to the media parts only")
			return
		}
		var snap map[string]publicRepresentation
		if publicMediaParts[part] {
			snap, err = s.publicMediaSnapshot(r.Context(), scope, loc)
		} else {
			snap, err = s.publicSnapshot(r.Context(), scope, loc)
		}
		if err != nil {
			s.deps.Logger.Error("build public projection", "error", err)
			writeContractError(w, http.StatusInternalServerError, "public_unavailable", "public data is unavailable")
			return
		}
		servePublicRepresentation(w, r, snap[part])
	}
}

func (s *Server) handlePublicActivityDetail(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "activityId")
	if !strings.HasPrefix(id, ids.ActivityPrefix+"_") {
		writeContractError(w, http.StatusNotFound, "not_found", "activity not found")
		return
	}
	detail, found, err := publicexport.Detail(s.deps.ActivityService, id)
	switch {
	case err != nil:
		s.deps.Logger.Error("build public activity detail", "error", err)
		writeContractError(w, http.StatusInternalServerError, "public_unavailable", "public data is unavailable")
	case !found:
		writeContractError(w, http.StatusNotFound, "not_found", "activity not found")
	default:
		w.Header().Set("Cache-Control", publicCacheControl)
		writeJSON(w, http.StatusOK, detail)
	}
}
