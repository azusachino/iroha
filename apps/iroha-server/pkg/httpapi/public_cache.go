package httpapi

import (
	"fmt"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	readcache "github.com/azusachino/iroha/apps/iroha-runtime/cache"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/publicexport"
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
	if snap.Meta.Undated, err = s.publicUndatedCounts(loc); err != nil {
		return nil, err
	}
	if snap.Meta.ScoreBuckets, snap.Meta.ScoreUnrated, err = s.publicScoreDistribution(loc, snap.Meta.Years); err != nil {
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
// publicUndatedCounts lists how many public records each media family holds
// with no usable date. It is the index of the archive's "date unavailable"
// group: a family absent from the result holds none, so the archive never has
// to fetch an undated part to find out whether it holds one. loc is the
// server's calendar timezone, the same one the undated part files its provider
// instants in.
func (s *Server) publicUndatedCounts(loc *time.Location) (publicexport.MetaUndated, error) {
	var undated publicexport.MetaUndated
	if s.deps.MediaService == nil {
		return undated, nil
	}
	counts, err := s.deps.MediaService.PublicUndatedCounts(loc.String())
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

// publicScoreDistribution counts how many public records each family holds in
// each normalised score bucket, per year and across every year. Like the year
// index and the undated counts it is scope-independent: every year request
// answers with the same distribution, so a chart never has to fetch a part to
// draw one. years is the year index, so every family answers every year the
// archive offers, with ten zeros where it holds nothing.
func (s *Server) publicScoreDistribution(loc *time.Location, years []publicexport.MetaYear) (publicexport.ScoreBuckets, publicexport.ScoreUnrated, error) {
	index := make([]int, 0, len(years))
	for _, year := range years {
		index = append(index, year.Year)
	}
	if s.deps.MediaService == nil {
		buckets, unrated := publicexport.ScoreDistribution(nil, index)
		return buckets, unrated, nil
	}
	counts, err := s.deps.MediaService.PublicScoreCounts(loc.String())
	if err != nil {
		return nil, nil, fmt.Errorf("count media scores: %w", err)
	}
	buckets, unrated := publicexport.ScoreDistribution(counts, index)
	return buckets, unrated, nil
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
		counts, err := s.deps.MediaService.PublicYearCounts(loc.String())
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
