// Package publicexport builds the public-facing projection of activity data.
// The archive-wide view is sanitized and can include rich detail for every
// exported activity. It has no HTTP or cache dependency: callers get plain
// data back and decide what to do with it.
package publicexport

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/activities"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/geocode"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/imagefetch"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
	"github.com/google/uuid"
)

// dateLayout is the plain calendar-date wire format the public archive files a
// media record under: it is a date, never an instant, so no consumer has to
// guess which day a timezone moves it to.
const dateLayout = "2006-01-02"

// Activity is the sanitized public view of an activity. It is a deliberate,
// separate type from the private activity DTO: it MUST NOT carry internal or
// source-linking fields (first_raw_file_id, source_activity_id, source_kind,
// internal timestamps). Do not replace this with the private DTO.
//
// Title ships verbatim and is not covered by the route/geo sanitization
// below — it's freeform text, so avoid putting private notes in workout
// titles if this data is ever published.
type Activity struct {
	ID             string     `json:"id"`
	SportType      string     `json:"sport_type"`
	Title          string     `json:"title"`
	StartedAt      time.Time  `json:"started_at"`
	EndedAt        *time.Time `json:"ended_at,omitempty"`
	Timezone       string     `json:"timezone"`
	DistanceM      *float64   `json:"distance_m,omitempty"`
	DurationS      *int       `json:"duration_s,omitempty"`
	MovingTimeS    *int       `json:"moving_time_s,omitempty"`
	ElevationGainM *float64   `json:"elevation_gain_m,omitempty"`
	AvgHR          *int       `json:"avg_hr,omitempty"`
	MaxHR          *int       `json:"max_hr,omitempty"`
	AvgPaceSPerKM  *float64   `json:"avg_pace_s_per_km,omitempty"`
}

// ActivityPage mirrors activities.Page, but with sanitized items and an
// already-encoded cursor token.
type ActivityPage struct {
	Items      []Activity `json:"items"`
	NextCursor *string    `json:"next_cursor"`
	HasMore    bool       `json:"has_more"`
}

// ToActivity sanitizes one activity for public consumption.
func ToActivity(activity models.Activity) Activity {
	return Activity{
		ID:             ids.Encode(ids.ActivityPrefix, activity.ID),
		SportType:      activity.SportType,
		Title:          activity.Title,
		StartedAt:      activity.StartedAt,
		EndedAt:        activity.EndedAt,
		Timezone:       activity.Timezone,
		DistanceM:      activity.DistanceM,
		DurationS:      activity.DurationS,
		MovingTimeS:    activity.MovingTimeS,
		ElevationGainM: activity.ElevationGainM,
		AvgHR:          activity.AvgHR,
		MaxHR:          activity.MaxHR,
		AvgPaceSPerKM:  activity.AvgPaceSPerKM,
	}
}

// Activities returns one sanitized page of activities matching filters.
func Activities(svc *activities.Service, filters activities.ListFilters) (ActivityPage, error) {
	page, err := svc.List(filters)
	if err != nil {
		return ActivityPage{}, err
	}

	items := make([]Activity, 0, len(page.Items))
	for _, row := range page.Items {
		items = append(items, ToActivity(row))
	}
	out := ActivityPage{Items: items, HasMore: page.HasMore}
	if page.NextCursor != nil {
		cursor := activities.EncodeCursor(*page.NextCursor)
		out.NextCursor = &cursor
	}
	return out, nil
}

// publicCoverPathPrefix is where the server serves a published item's cover,
// relative so the archive works from any origin that proxies /public/v1.
const publicCoverPathPrefix = "/public/v1/media/"

// publicCoverURL is the same-origin cover this entry should show, versioned by
// the upstream URL's hash: a replaced cover changes the URL, so the immutable
// cache response can never go stale. Empty when the item records no cover.
func publicCoverURL(mediaID uuid.UUID, coverImageURL string) string {
	if coverImageURL == "" {
		return ""
	}
	return publicCoverPathPrefix + ids.Encode(ids.MediaPrefix, mediaID) + "/cover?v=" + imagefetch.Key(coverImageURL)
}

// Book is the sanitized public view of one book's reading record. Like
// Activity above it is a deliberate, separate type: it MUST NOT carry
// source-provider ids, external refs, notes, ratings, reading time or
// progress detail. Do not replace it with the private media DTO.
type Book struct {
	ID               string     `json:"id"`
	Title            string     `json:"title"`
	OriginalTitle    string     `json:"original_title,omitempty"`
	OriginalLanguage string     `json:"original_language,omitempty"`
	CoverURL         string     `json:"cover_url,omitempty"`
	Authors          []string   `json:"authors"`
	Status           string     `json:"status"`
	StartedAt        *time.Time `json:"started_at,omitempty"`
	FinishedAt       *time.Time `json:"finished_at,omitempty"`
}

// ToBook sanitizes one exported book for public consumption.
func ToBook(row media.BookExport) (Book, error) {
	var authors []string
	if row.AuthorsJSON != "" {
		if err := json.Unmarshal([]byte(row.AuthorsJSON), &authors); err != nil {
			return Book{}, fmt.Errorf("decode authors for %s: %w", row.ID, err)
		}
	}
	if authors == nil {
		authors = []string{}
	}
	return Book{
		ID:               ids.Encode(ids.MediaPrefix, row.ID),
		Title:            row.Title,
		OriginalTitle:    row.OriginalTitle,
		OriginalLanguage: row.OriginalLanguage,
		CoverURL:         publicCoverURL(row.ID, row.CoverImageURL),
		Authors:          authors,
		Status:           row.Status,
		StartedAt:        row.StartedOn,
		FinishedAt:       row.CompletedOn,
	}, nil
}

// Books returns the sanitized reading list inside the scope, newest
// completion first.
func Books(svc *media.Service, scope media.ExportScope) ([]Book, error) {
	rows, err := svc.ExportBooks(scope)
	if err != nil {
		return nil, err
	}
	books := make([]Book, 0, len(rows))
	for _, row := range rows {
		book, err := ToBook(row)
		if err != nil {
			return nil, err
		}
		books = append(books, book)
	}
	return books, nil
}

// MediaEntry is the sanitized public view of one anime, game or manga record.
// It is a deliberate, separate type: it MUST NOT carry a score, provider ids,
// external refs, matching metadata (matched_by, confidence) or notes. Title is
// the resolved item title; OriginalTitle is the work's own title in its own
// language and is omitted when the source did not record one. ProgressUnits
// and ProgressTotal are null when the item has no counted unit.
//
// Date is the calendar date the archive files the record under and DateBasis
// says which field resolved it (a completion, a start, or the provider's own
// list-entry update, published as "logged"). DatePrecision is how much of that
// date the source supplied: a month or year date carries a representative first
// day, so a consumer must render it through the precision and never print the
// day. StartedAt/FinishedAt stay day-precision only and are never filled from a
// coarse date.
type MediaEntry struct {
	ID               string     `json:"id"`
	Title            string     `json:"title"`
	OriginalTitle    string     `json:"original_title,omitempty"`
	OriginalLanguage string     `json:"original_language,omitempty"`
	CoverURL         string     `json:"cover_url,omitempty"`
	Format           string     `json:"format"`
	Status           string     `json:"status"`
	ProgressUnits    *float64   `json:"progress_units"`
	ProgressTotal    *float64   `json:"progress_total"`
	StartedAt        *time.Time `json:"started_at,omitempty"`
	FinishedAt       *time.Time `json:"finished_at,omitempty"`
	Date             string     `json:"date,omitempty"`
	DateBasis        string     `json:"date_basis,omitempty"`
	DatePrecision    string     `json:"date_precision,omitempty"`
}

// ToMediaEntry sanitizes one exported anime, game or manga row. Progress is
// dropped (null) when the row has no unit: a bare count would be meaningless.
func ToMediaEntry(row media.MediaExport) MediaEntry {
	entry := MediaEntry{
		ID:               ids.Encode(ids.MediaPrefix, row.ID),
		Title:            row.Title,
		OriginalTitle:    row.OriginalTitle,
		OriginalLanguage: row.OriginalLanguage,
		CoverURL:         publicCoverURL(row.ID, row.CoverImageURL),
		Format:           row.MediaType,
		Status:           row.Status,
		StartedAt:        row.StartedOn,
		FinishedAt:       row.CompletedOn,
		DateBasis:        row.DateBasis,
		DatePrecision:    row.DatePrecision,
	}
	if row.FiledOn != nil {
		entry.Date = row.FiledOn.Format(dateLayout)
	}
	if row.Unit != "" {
		entry.ProgressUnits, entry.ProgressTotal = row.Position, row.Total
	}
	return entry
}

func mediaEntries(svc *media.Service, family string, scope media.ExportScope) ([]MediaEntry, error) {
	rows, err := svc.ExportFamily(family, scope)
	if err != nil {
		return nil, err
	}
	entries := make([]MediaEntry, 0, len(rows))
	for _, row := range rows {
		entries = append(entries, ToMediaEntry(row))
	}
	return entries, nil
}

// Anime returns the sanitized anime list inside the scope, newest completion
// first.
func Anime(svc *media.Service, scope media.ExportScope) ([]MediaEntry, error) {
	return mediaEntries(svc, "anime", scope)
}

// Games returns the sanitized games list inside the scope, newest completion
// first.
func Games(svc *media.Service, scope media.ExportScope) ([]MediaEntry, error) {
	return mediaEntries(svc, "game", scope)
}

// Manga returns the sanitized manga list (manga, one-shot, light novel) inside
// the scope, newest completion first. Its progress counts volumes; the unit is
// not published.
func Manga(svc *media.Service, scope media.ExportScope) ([]MediaEntry, error) {
	return mediaEntries(svc, "manga_book", scope)
}

// Summary is a thin pass-through — activities.Summary is already an
// aggregate, so it carries nothing that needs sanitizing.
func Summary(svc *activities.Service, year, sport string) (activities.Summary, error) {
	return svc.Summary(year, sport)
}

// SummaryInTimezone groups the aggregate in the server's calendar timezone, so
// a year boundary agrees with the year an activity's date is shown under.
func SummaryInTimezone(svc *activities.Service, year, sport, timezone string) (activities.Summary, error) {
	return svc.SummaryInTimezone(year, sport, timezone)
}

// Meta carries when a static snapshot was generated, so the public site can
// show a freshness indicator instead of implying its data is live.
type Meta struct {
	GeneratedAt    time.Time   `json:"generated_at"`
	RoutesIncluded bool        `json:"routes_included"`
	ActivityCount  int         `json:"activity_count"`
	Years          []MetaYear  `json:"years"`
	Undated        MetaUndated `json:"undated"`
	// ScoreBuckets and ScoreUnrated are the archive's score distribution:
	// per family and per scope, how many titles fall in each normalised
	// bucket and how many carry no rating. They are aggregate by
	// construction, which is what keeps a per-title score out of the
	// projection entirely.
	ScoreBuckets ScoreBuckets `json:"score_buckets"`
	ScoreUnrated ScoreUnrated `json:"score_unrated"`
}

// MetaUndated is the number of public records per family that carry no usable
// date. It is a separate object, never a row in Years: an undated record
// belongs to no calendar year, and offering it as one would put a non-year in
// a list of years.
type MetaUndated struct {
	Books int `json:"books"`
	Anime int `json:"anime"`
	Games int `json:"games"`
	Manga int `json:"manga"`
}

// MetaYear is one year the archive can browse, with the public record count of
// every part in it. It lets the archive offer a year without first fetching
// that year's part, and it replaces the old "every year" request: a year is a
// choice now, not a payload.
type MetaYear struct {
	Year       int `json:"year"`
	Activities int `json:"activities"`
	Books      int `json:"books"`
	Anime      int `json:"anime"`
	Games      int `json:"games"`
	Manga      int `json:"manga"`
}

// RouteFeatureCollection and RouteFeature are minimal GeoJSON types for the
// public route lines — just enough to describe a LineString per route.
type RouteFeatureCollection struct {
	Type     string         `json:"type"`
	Features []RouteFeature `json:"features"`
}

type RouteFeature struct {
	Type       string            `json:"type"`
	Geometry   RouteGeometry     `json:"geometry"`
	Properties RouteFeatureProps `json:"properties"`
}

type RouteGeometry struct {
	Type        string       `json:"type"`
	Coordinates [][2]float64 `json:"coordinates"`
}

type RouteFeatureProps struct {
	ActivityID string `json:"activity_id"`
	SportType  string `json:"sport_type"`
	Year       string `json:"year"`
	City       string `json:"city"`
	CityStatus string `json:"city_status"`
}

// Routes returns the activity route lines inside the scope, decimated for
// snapshot size, with a best-effort city label resolved from the existing
// geocode cache. EnqueueRefresh is the only place that ever warms the geocode
// cache, so refreshOnMiss must be true for the live /api/v1/activities/routes
// handler (it's how city labels resolve at all over time); the read-only
// iroha-export-public CLI passes false, since a static export run shouldn't be
// triggering new background lookups. The undated scope has no routes: a route
// line always belongs to a dated activity.
func Routes(ctx context.Context, activitySvc *activities.Service, geocodeSvc *geocode.Service, refreshOnMiss bool, scope Scope) (RouteFeatureCollection, error) {
	if scope.Undated {
		return RouteFeatureCollection{Type: "FeatureCollection", Features: []RouteFeature{}}, nil
	}
	lines, err := activitySvc.RouteLines(scope.YearString())
	if err != nil {
		return RouteFeatureCollection{}, fmt.Errorf("route lines: %w", err)
	}

	features := make([]RouteFeature, 0, len(lines))
	for _, line := range lines {
		city := "Unknown"
		cityStatus := "pending"
		if len(line.Points) > 0 && geocodeSvc != nil {
			lon := line.Points[0][0]
			lat := line.Points[0][1]
			if val, ok, err := geocodeSvc.LookupCity(ctx, lat, lon); err == nil && ok {
				city = val
				cityStatus = "resolved"
			} else if refreshOnMiss {
				_ = geocodeSvc.EnqueueRefresh(ctx, lat, lon)
			}
		}

		features = append(features, RouteFeature{
			Type:     "Feature",
			Geometry: RouteGeometry{Type: "LineString", Coordinates: line.Points},
			Properties: RouteFeatureProps{
				ActivityID: ids.Encode(ids.ActivityPrefix, line.ActivityID),
				SportType:  line.SportType,
				Year:       line.Year,
				City:       city,
				CityStatus: cityStatus,
			},
		})
	}
	return RouteFeatureCollection{Type: "FeatureCollection", Features: features}, nil
}
