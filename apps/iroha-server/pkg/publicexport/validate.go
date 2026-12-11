package publicexport

import (
	"fmt"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/activities"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
)

// Validate checks the sanitized export for schema and privacy invariants
// immediately before it is written to disk and published. It is a
// regression gate: a future change to Activity, Summary, or route
// sanitization that reintroduces a private field or an out-of-range value
// should fail here instead of silently reaching the public site.
func Validate(summary activities.Summary, activityList []Activity, routes RouteFeatureCollection, books []Book) error {
	if err := validateSummary(summary); err != nil {
		return fmt.Errorf("summary: %w", err)
	}
	for _, activity := range activityList {
		if err := validateActivity(activity); err != nil {
			return fmt.Errorf("activity %s: %w", activity.ID, err)
		}
	}
	for i, feature := range routes.Features {
		if err := validateRouteFeature(feature); err != nil {
			return fmt.Errorf("route feature %d: %w", i, err)
		}
	}
	return ValidateBooks(books)
}

// ValidateMeta checks the archive index the meta part publishes. A negative
// count is a counting bug, not an archive that lost records, so it must fail
// here rather than reach the site as a nonsense number. The score buckets are
// held to their own contract: every published family answers every scope with
// ten buckets and the matching unrated count, so a chart cannot read a missing
// key as an empty one.
func ValidateMeta(meta Meta) error {
	for _, count := range []struct {
		family string
		n      int
	}{
		{"books", meta.Undated.Books},
		{"anime", meta.Undated.Anime},
		{"games", meta.Undated.Games},
		{"manga", meta.Undated.Manga},
	} {
		if count.n < 0 {
			return fmt.Errorf("undated %s count %d must not be negative", count.family, count.n)
		}
	}
	return validateScoreDistribution(meta)
}

// validateScoreDistribution checks the published score buckets against the
// contract slice 28 builds the chart from: a key per published family, a scope
// per year the archive offers plus "all", ten buckets in every array, a
// non-negative count everywhere, and an unrated count for exactly the scopes
// that have buckets.
func validateScoreDistribution(meta Meta) error {
	for _, family := range media.PublicFamilyNames() {
		buckets, ok := meta.ScoreBuckets[family]
		if !ok {
			return fmt.Errorf("score_buckets is missing family %q", family)
		}
		unrated, ok := meta.ScoreUnrated[family]
		if !ok {
			return fmt.Errorf("score_unrated is missing family %q", family)
		}
		if _, ok := buckets[media.ScoreScopeAll]; !ok {
			return fmt.Errorf("score_buckets.%s is missing the %q scope", family, media.ScoreScopeAll)
		}
		for scope, counts := range buckets {
			if len(counts) != media.ScoreBucketCount {
				return fmt.Errorf("score_buckets.%s.%s holds %d buckets, want %d", family, scope, len(counts), media.ScoreBucketCount)
			}
			for index, count := range counts {
				if count < 0 {
					return fmt.Errorf("score_buckets.%s.%s[%d] = %d must not be negative", family, scope, index, count)
				}
			}
			if _, ok := unrated[scope]; !ok {
				return fmt.Errorf("score_unrated.%s is missing scope %q", family, scope)
			}
		}
		for scope, count := range unrated {
			if count < 0 {
				return fmt.Errorf("score_unrated.%s.%s = %d must not be negative", family, scope, count)
			}
			if _, ok := buckets[scope]; !ok {
				return fmt.Errorf("score_buckets.%s is missing scope %q", family, scope)
			}
		}
	}
	return nil
}

// ValidateBooks checks the independently served reading list.
func ValidateBooks(books []Book) error {
	for _, book := range books {
		if err := validateBook(book); err != nil {
			return fmt.Errorf("book %s: %w", book.ID, err)
		}
	}
	return nil
}

// StatusCompleted is the only reading status that is public.
const StatusCompleted = "completed"

func validateBook(book Book) error {
	// Like activities: a raw internal UUID would mean the sanitizer was
	// bypassed for this record.
	if !strings.HasPrefix(book.ID, ids.MediaPrefix+"_") {
		return fmt.Errorf("id is not %s-prefixed", ids.MediaPrefix)
	}
	if strings.TrimSpace(book.Title) == "" {
		return fmt.Errorf("empty title")
	}
	if len(book.Title) > maxMediaFieldLen || len(book.OriginalTitle) > maxMediaFieldLen || len(book.OriginalLanguage) > maxMediaFieldLen {
		return fmt.Errorf("field too long")
	}
	if err := validateCoverURL(book.CoverURL); err != nil {
		return err
	}
	if err := rejectPrivateEntryKeys(book); err != nil {
		return err
	}
	if book.Status != StatusCompleted {
		return fmt.Errorf("status %q is not public; only %q books are", book.Status, StatusCompleted)
	}
	if len(book.Authors) > 32 {
		return fmt.Errorf("too many authors")
	}
	for _, author := range book.Authors {
		if strings.TrimSpace(author) == "" {
			return fmt.Errorf("empty author name")
		}
	}
	return nil
}

// StatusInProgress is the other public media status, for anime and games.
const StatusInProgress = "in_progress"

const maxMediaFieldLen = 512

// ValidateAnime checks the independently served anime list.
func ValidateAnime(entries []MediaEntry) error { return validateMediaEntries("anime", entries) }

// ValidateGames checks the independently served games list.
func ValidateGames(entries []MediaEntry) error { return validateMediaEntries("game", entries) }

// ValidateManga checks the independently served manga list.
func ValidateManga(entries []MediaEntry) error { return validateMediaEntries("manga", entries) }

func validateMediaEntries(kind string, entries []MediaEntry) error {
	for _, entry := range entries {
		if err := validateMediaEntry(entry); err != nil {
			return fmt.Errorf("%s %s: %w", kind, entry.ID, err)
		}
	}
	return nil
}

func validateMediaEntry(entry MediaEntry) error {
	if !strings.HasPrefix(entry.ID, ids.MediaPrefix+"_") {
		return fmt.Errorf("id is not %s-prefixed", ids.MediaPrefix)
	}
	if strings.TrimSpace(entry.Title) == "" {
		return fmt.Errorf("empty title")
	}
	if len(entry.Title) > maxMediaFieldLen || len(entry.Format) > maxMediaFieldLen {
		return fmt.Errorf("field too long")
	}
	if len(entry.OriginalTitle) > maxMediaFieldLen || len(entry.OriginalLanguage) > maxMediaFieldLen {
		return fmt.Errorf("original title field too long")
	}
	if err := validateCoverURL(entry.CoverURL); err != nil {
		return err
	}
	if err := rejectPrivateEntryKeys(entry); err != nil {
		return err
	}
	if entry.Status != StatusCompleted && entry.Status != StatusInProgress {
		return fmt.Errorf("status %q is not public; only %q and %q are", entry.Status, StatusCompleted, StatusInProgress)
	}
	if err := validateMediaDate(entry); err != nil {
		return err
	}
	for _, v := range []*float64{entry.ProgressUnits, entry.ProgressTotal} {
		if v != nil && *v < 0 {
			return fmt.Errorf("negative progress")
		}
	}
	return nil
}

// validateMediaDate checks the archive date's contract: a row states both the
// basis and the precision of the date it is filed under, or states neither. A
// coarse date carries a representative first day, so it must sit exactly there:
// any other day would be a day the source never supplied, and the client renders
// it through the precision instead.
func validateMediaDate(entry MediaEntry) error {
	if entry.Date == "" {
		if entry.DateBasis != "" || entry.DatePrecision != "" {
			return fmt.Errorf("date_basis %q without a date", entry.DateBasis)
		}
		return nil
	}
	date, err := time.Parse(dateLayout, entry.Date)
	if err != nil {
		return fmt.Errorf("date %q is not a calendar date", entry.Date)
	}
	switch entry.DateBasis {
	case media.DateBasisCompleted, media.DateBasisStarted:
	case media.DateBasisListUpdated:
		if entry.DatePrecision != media.DatePrecisionDay {
			return fmt.Errorf("a logged date is the provider's record time, not %q precision", entry.DatePrecision)
		}
	default:
		return fmt.Errorf("date_basis %q is not a published basis", entry.DateBasis)
	}
	switch entry.DatePrecision {
	case media.DatePrecisionDay:
	case media.DatePrecisionMonth:
		if date.Day() != 1 {
			return fmt.Errorf("month-precision date %q must sit on the first of its month", entry.Date)
		}
	case media.DatePrecisionYear:
		if date.Day() != 1 || date.Month() != time.January {
			return fmt.Errorf("year-precision date %q must sit on January 1st", entry.Date)
		}
	default:
		return fmt.Errorf("date_precision %q is not a published precision", entry.DatePrecision)
	}
	return nil
}

// validateCoverURL keeps every published cover on iroha's own route: a provider
// CDN URL here would send a visitor's browser to that provider, which is the
// thing this projection exists to prevent.
func validateCoverURL(value string) error {
	if value == "" {
		return nil
	}
	if len(value) > maxMediaFieldLen {
		return fmt.Errorf("cover_url too long")
	}
	if !strings.HasPrefix(value, publicCoverPathPrefix) || !strings.Contains(value, "/cover?v=") {
		return fmt.Errorf("cover_url %q is not a public cover path", value)
	}
	return nil
}

func validateSummary(summary activities.Summary) error {
	if summary.Totals.ActivityCount < 0 || summary.Totals.DistanceM < 0 ||
		summary.Totals.DistanceKnownCount < 0 || summary.Totals.DistanceUnknownCount < 0 ||
		summary.Totals.DurationS < 0 || summary.Totals.ElevationGainM < 0 {
		return fmt.Errorf("totals must not be negative")
	}
	for _, buckets := range [][]activities.SummaryBucket{summary.ByYear, summary.ByMonth, summary.BySport} {
		for _, bucket := range buckets {
			if bucket.ActivityCount < 0 || bucket.DistanceM < 0 || bucket.DistanceKnownCount < 0 || bucket.DistanceUnknownCount < 0 || bucket.DurationS < 0 || bucket.ElevationGainM < 0 {
				return fmt.Errorf("bucket %q must not be negative", bucket.Key)
			}
		}
	}
	return nil
}

func validateActivity(activity Activity) error {
	// A raw internal UUID here (rather than an "act_"-prefixed public ID)
	// would mean the sanitizer was bypassed for this record.
	if !strings.HasPrefix(activity.ID, ids.ActivityPrefix+"_") {
		return fmt.Errorf("id is not %s-prefixed", ids.ActivityPrefix)
	}
	if activity.DistanceM != nil && *activity.DistanceM < 0 {
		return fmt.Errorf("negative distance_m")
	}
	if activity.DurationS != nil && *activity.DurationS < 0 {
		return fmt.Errorf("negative duration_s")
	}
	if activity.MovingTimeS != nil && *activity.MovingTimeS < 0 {
		return fmt.Errorf("negative moving_time_s")
	}
	if activity.EndedAt != nil && activity.EndedAt.Before(activity.StartedAt) {
		return fmt.Errorf("ended_at before started_at")
	}
	return nil
}

func validateRouteFeature(feature RouteFeature) error {
	if feature.Type != "Feature" || feature.Geometry.Type != "LineString" {
		return fmt.Errorf("unexpected geometry type %q/%q", feature.Type, feature.Geometry.Type)
	}
	if !strings.HasPrefix(feature.Properties.ActivityID, ids.ActivityPrefix+"_") {
		return fmt.Errorf("activity_id is not %s-prefixed", ids.ActivityPrefix)
	}
	for _, point := range feature.Geometry.Coordinates {
		lon, lat := point[0], point[1]
		if lon < -180 || lon > 180 || lat < -90 || lat > 90 {
			return fmt.Errorf("coordinate (%f, %f) out of range", lon, lat)
		}
	}
	return nil
}
