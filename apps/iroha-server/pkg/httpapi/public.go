package httpapi

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	readcache "github.com/azusachino/iroha/apps/iroha-runtime/cache"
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
	// publicCacheControl lets browsers and the edge keep public data a day.
	publicCacheControl = "public, max-age=86400"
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

// publicSnapshotCache holds the last validated projection per scope, so a
// visitor asking for 2026 does not evict the 2025 representation. Rebuilds of
// one scope are serialized, so a burst of visitors triggers one computation.
type publicSnapshotCache struct {
	mu      sync.Mutex
	entries map[string]publicCacheEntry
}

type publicCacheEntry struct {
	encoded  map[string]publicRepresentation
	builtAt  time.Time
	revision string
}

// parsePublicScope reads ?year= and resolves the server's calendar timezone.
// An absent parameter is the current year, not "every year": that is what
// keeps a part from returning a megabyte by default.
func (s *Server) parsePublicScope(r *http.Request) (publicexport.Scope, *time.Location, error) {
	loc, err := time.LoadLocation(s.deps.Config.Server.Timezone)
	if err != nil {
		return publicexport.Scope{}, nil, fmt.Errorf("load server timezone: %w", err)
	}
	raw := strings.TrimSpace(r.URL.Query().Get(publicScopeQuery))
	switch raw {
	case "":
		return publicexport.Scope{Year: s.now().In(loc).Year()}, loc, nil
	case publicScopeUndated:
		return publicexport.Scope{Undated: true}, loc, nil
	}
	year, convErr := strconv.Atoi(raw)
	if convErr != nil || len(raw) != 4 || year < publicScopeMinYear || year > publicScopeMaxYear {
		return publicexport.Scope{}, nil, fmt.Errorf("%s must be a four-digit year or %q", publicScopeQuery, publicScopeUndated)
	}
	return publicexport.Scope{Year: year}, loc, nil
}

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
	w.Header().Set("Cache-Control", publicCacheControl)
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
			snap, err = s.publicMediaSnapshot(r, scope)
		} else {
			snap, err = s.publicSnapshot(r, scope, loc)
		}
		if err != nil {
			s.deps.Logger.Error("build public projection", "error", err)
			writeContractError(w, http.StatusInternalServerError, "public_unavailable", "public data is unavailable")
			return
		}
		servePublicRepresentation(w, r, snap[part])
	}
}

func (s *Server) publicSnapshot(r *http.Request, scope publicexport.Scope, loc *time.Location) (map[string]publicRepresentation, error) {
	cache := s.publicCache
	cache.mu.Lock()
	defer cache.mu.Unlock()
	now := s.now()
	vector, err := s.readCacheRevisionVector(r.Context(), readcache.NamespaceActivities)
	if err != nil {
		return nil, err
	}
	revision := fmt.Sprint(vector)
	if entry, ok := cache.entries[scope.Key()]; ok && !entry.builtAt.IsZero() && now.Sub(entry.builtAt) < publicSnapshotTTL && revision == entry.revision {
		return entry.encoded, nil
	}
	snap, err := publicexport.BuildSnapshot(r.Context(), s.deps.ActivityService, s.deps.GeocodeService, now, scope, loc)
	if err != nil {
		return nil, err
	}
	if snap.Meta.Years, err = s.publicYearIndex(loc); err != nil {
		return nil, err
	}
	if snap.Meta.Undated, err = s.publicUndatedCounts(); err != nil {
		return nil, err
	}
	if err = publicexport.ValidateMeta(snap.Meta); err != nil {
		return nil, err
	}
	encoded, err := encodePublicSnapshot(snap)
	if err != nil {
		return nil, err
	}
	if cache.entries == nil {
		cache.entries = make(map[string]publicCacheEntry)
	}
	cache.entries[scope.Key()] = publicCacheEntry{encoded: encoded, builtAt: now, revision: revision}
	return encoded, nil
}

// publicYearIndex lists the years the archive can browse, newest first, with
// each part's public record count. It is scope-independent: every year request
// answers with the same index, so the archive never has to fetch a year to find
// out whether it exists. The current year is always present, because that is
// what a bare request serves.
// publicUndatedCounts lists how many public records each media family holds
// with no usable date. It is the index of the archive's "date unavailable"
// group: a family absent from the result holds none, so the archive never has
// to fetch an undated part to find out whether it holds one.
func (s *Server) publicUndatedCounts() (publicexport.MetaUndated, error) {
	var undated publicexport.MetaUndated
	if s.deps.MediaService == nil {
		return undated, nil
	}
	counts, err := s.deps.MediaService.PublicUndatedCounts()
	if err != nil {
		return undated, fmt.Errorf("count undated media: %w", err)
	}
	for _, count := range counts {
		switch count.Family {
		case "books":
			undated.Books = count.Count
		case "anime":
			undated.Anime = count.Count
		case "games":
			undated.Games = count.Count
		case "manga":
			undated.Manga = count.Count
		}
	}
	return undated, nil
}

func (s *Server) publicYearIndex(loc *time.Location) ([]publicexport.MetaYear, error) {
	index := map[int]*publicexport.MetaYear{}
	row := func(year int) *publicexport.MetaYear {
		if existing, ok := index[year]; ok {
			return existing
		}
		created := &publicexport.MetaYear{Year: year}
		index[year] = created
		return created
	}
	if s.deps.ActivityService != nil {
		counts, err := s.deps.ActivityService.PublicYearCounts(loc.String())
		if err != nil {
			return nil, fmt.Errorf("count activity years: %w", err)
		}
		for _, count := range counts {
			row(count.Year).Activities = count.Count
		}
	}
	if s.deps.MediaService != nil {
		counts, err := s.deps.MediaService.PublicYearCounts()
		if err != nil {
			return nil, fmt.Errorf("count media years: %w", err)
		}
		for _, count := range counts {
			year := row(count.Year)
			switch count.Family {
			case "books":
				year.Books = count.Count
			case "anime":
				year.Anime = count.Count
			case "games":
				year.Games = count.Count
			case "manga":
				year.Manga = count.Count
			}
		}
	}
	row(s.now().In(loc).Year())
	years := make([]int, 0, len(index))
	for year := range index {
		years = append(years, year)
	}
	sort.Sort(sort.Reverse(sort.IntSlice(years)))
	out := make([]publicexport.MetaYear, 0, len(years))
	for _, year := range years {
		out = append(out, *index[year])
	}
	return out, nil
}

// publicMediaParts are the parts built together from one media snapshot.
var publicMediaParts = map[string]bool{"books": true, "anime": true, "games": true, "manga": true}

func encodePublicPart(value any) (publicRepresentation, error) {
	body, err := json.Marshal(value)
	if err != nil {
		return publicRepresentation{}, err
	}
	body = append(body, '\n')
	return publicRepresentation{body: body, etag: fmt.Sprintf("\"%x\"", sha256.Sum256(body))}, nil
}

// publicMediaSnapshot builds every validated media part for one scope in one
// pass, so the books, anime, games and manga parts share one revision check
// and one cache entry.
func (s *Server) publicMediaSnapshot(r *http.Request, scope publicexport.Scope) (map[string]publicRepresentation, error) {
	cache := s.publicMediaCache
	cache.mu.Lock()
	defer cache.mu.Unlock()
	now := s.now()
	vector, err := s.readCacheRevisionVector(r.Context(), readcache.NamespaceMedia)
	if err != nil {
		return nil, err
	}
	revision := fmt.Sprint(vector)
	if entry, ok := cache.entries[scope.Key()]; ok && !entry.builtAt.IsZero() && now.Sub(entry.builtAt) < publicSnapshotTTL && revision == entry.revision {
		return entry.encoded, nil
	}
	mediaScope := scope.MediaScope()
	books, err := publicexport.Books(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateBooks(books); err != nil {
		return nil, err
	}
	anime, err := publicexport.Anime(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateAnime(anime); err != nil {
		return nil, err
	}
	games, err := publicexport.Games(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateGames(games); err != nil {
		return nil, err
	}
	manga, err := publicexport.Manga(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateManga(manga); err != nil {
		return nil, err
	}
	encoded := make(map[string]publicRepresentation, len(publicMediaParts))
	for part, value := range map[string]any{"books": books, "anime": anime, "games": games, "manga": manga} {
		if encoded[part], err = encodePublicPart(value); err != nil {
			return nil, err
		}
	}
	if cache.entries == nil {
		cache.entries = make(map[string]publicCacheEntry)
	}
	cache.entries[scope.Key()] = publicCacheEntry{encoded: encoded, builtAt: now, revision: revision}
	return encoded, nil
}

// publicCoverCacheControl marks a public cover immutable: the URL carries the
// cover URL's hash, so a replaced cover is a new URL, never a stale one.
const publicCoverCacheControl = "public, max-age=31536000, immutable"

// handlePublicMediaCover serves one published item's cover. Anything the public
// export would not publish answers 404, so the route cannot confirm that an id
// exists outside the archive.
func (s *Server) handlePublicMediaCover(w http.ResponseWriter, r *http.Request) {
	id, err := ids.Decode(ids.MediaPrefix, chi.URLParam(r, "mediaId"))
	if err != nil {
		writeContractError(w, http.StatusNotFound, "not_found", "cover not found")
		return
	}
	coverURL, found, err := s.deps.MediaService.PublicCover(id)
	switch {
	case err != nil:
		s.deps.Logger.Error("lookup public cover", "error", err)
		writeContractError(w, http.StatusInternalServerError, "public_unavailable", "public data is unavailable")
	case !found:
		writeContractError(w, http.StatusNotFound, "not_found", "cover not found")
	default:
		s.serveCover(w, r, coverURL, publicCoverCacheControl)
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
