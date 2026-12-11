//go:build integration

package httpapi

import (
	"encoding/json"
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// publicScoreMeta is the meta part as the showcase reads it: the score
// distribution beside the year and undated indexes it must agree with.
type publicScoreMeta struct {
	Undated familyCounts `json:"undated"`
	Years   []struct {
		Year int `json:"year"`
		familyCounts
	} `json:"years"`
	ScoreBuckets map[string]map[string][]int `json:"score_buckets"`
	ScoreUnrated map[string]map[string]int   `json:"score_unrated"`
}

func fetchPublicScoreMeta(t *testing.T, server http.Handler) publicScoreMeta {
	t.Helper()
	rec := publicGet(t, server, "/public/v1/meta")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET meta = %d %s", rec.Code, rec.Body.String())
	}
	var meta publicScoreMeta
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode meta: %v", err)
	}
	return meta
}

// seedScoredMedia puts one media record in the archive with a completion date
// (nil means undated) and no rating; the rating cases add their own evidence.
func seedScoredMedia(t *testing.T, db *gorm.DB, kind, mediaType, title, status string, completedOn *time.Time) uuid.UUID {
	t.Helper()
	itemID := seedItem(t, db, seedWork(t, db, kind), mediaType, title)
	precision := ""
	if completedOn != nil {
		precision = "day"
	}
	if err := db.Exec(`insert into tb_media_progress (media_item_id, status, unit, position, total,
		hidden_from_continue, completed_on_value, completed_on_precision, last_update_at, updated_at)
		values (?, ?, '', 1, 12, false, ?, ?, ?, ?)`,
		itemID, status, completedOn, precision,
		time.Date(2026, time.June, 1, 0, 0, 0, 0, time.UTC), time.Now().UTC()).Error; err != nil {
		t.Fatalf("seed %s progress: %v", title, err)
	}
	return itemID
}

// seedRatedState writes one rated provider state, which is what an imported
// AniList or Bangumi list entry leaves behind: a rating with the scale it was
// given on, never Iroha's own timestamps.
func seedRatedState(t *testing.T, db *gorm.DB, itemID uuid.UUID, at time.Time, rating, scale float64) {
	t.Helper()
	if err := db.Exec(`insert into tb_media_state_history (id, media_item_id, source_kind, observed_at,
		time_basis, change_kind, state_fingerprint, rating, rating_scale, created_at)
		values (?, ?, 'test', ?, 'provider_recorded', 'changed', ?, ?, ?, ?)`,
		uuid.New(), itemID, at, uuid.NewString(), rating, scale, time.Now().UTC()).Error; err != nil {
		t.Fatalf("seed rated state: %v", err)
	}
}

// TestIntegrationPublicMetaPublishesScoreBuckets drives the published score
// distribution: a rating normalises onto a 0-10 scale whatever scale the source
// used, the bucket edges (0, 1, 10) land where the contract says, an unrated
// record is counted apart from the buckets, and a title counts once at its
// latest rating. Every expectation below is a hand-worked literal from the
// seeds, not a value the projection computed for itself.
func TestIntegrationPublicMetaPublishesScoreBuckets(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	thisYear := serverYear(t, server)
	lastYear := thisYear - 1
	on := func(year int, month time.Month, day int) *time.Time {
		value := time.Date(year, month, day, 12, 0, 0, 0, time.UTC)
		return &value
	}
	rated := func(itemID uuid.UUID, at time.Time, rating, scale float64) uuid.UUID {
		seedRatingEvent(t, db, itemID, at, rating, scale)
		return itemID
	}

	// Anime: a ten-point scale at both extremes, a hundred-point scale, and one
	// record with no rating at all.
	rated(seedScoredMedia(t, db, "anime", "anime_season", "Nine Point Five", "completed", on(thisYear, time.May, 1)), time.Date(thisYear, time.May, 2, 0, 0, 0, 0, time.UTC), 9.5, 10)
	rated(seedScoredMedia(t, db, "anime", "movie", "Eighty Five", "completed", on(thisYear, time.April, 1)), time.Date(thisYear, time.April, 2, 0, 0, 0, 0, time.UTC), 85, 100)
	rated(seedScoredMedia(t, db, "anime", "ova", "Zero", "completed", on(thisYear, time.March, 1)), time.Date(thisYear, time.March, 2, 0, 0, 0, 0, time.UTC), 0, 10)
	rated(seedScoredMedia(t, db, "anime", "movie", "Perfect", "completed", on(lastYear, time.June, 1)), time.Date(lastYear, time.June, 2, 0, 0, 0, 0, time.UTC), 10, 10)
	rated(seedScoredMedia(t, db, "anime", "special", "One", "completed", on(lastYear, time.July, 1)), time.Date(lastYear, time.July, 2, 0, 0, 0, 0, time.UTC), 1, 10)
	seedScoredMedia(t, db, "anime", "anime_season", "Unrated Season", "in_progress", on(thisYear, time.February, 1))

	// Books: the same normalised score from a ten- and a hundred-point scale
	// must land in one bucket, one unrated record is counted apart, and an
	// undated record belongs to "all" without entering any calendar year.
	rated(seedScoredMedia(t, db, "book", "book", "Eight Of Ten", "completed", on(thisYear, time.May, 1)), time.Date(thisYear, time.May, 2, 0, 0, 0, 0, time.UTC), 8, 10)
	rated(seedScoredMedia(t, db, "book", "book", "Eighty Of Hundred", "completed", on(thisYear, time.May, 1)), time.Date(thisYear, time.May, 3, 0, 0, 0, 0, time.UTC), 80, 100)
	seedScoredMedia(t, db, "book", "book", "Unrated Book", "completed", on(thisYear, time.January, 1))
	rated(seedScoredMedia(t, db, "book", "book", "Undated Five", "completed", nil), time.Date(thisYear, time.January, 2, 0, 0, 0, 0, time.UTC), 5, 10)

	// Games: the provider's latest rated state is the one that counts, and the
	// older rating on the same title must not count a second time.
	history := seedScoredMedia(t, db, "game", "game", "History Wins", "completed", on(thisYear, time.August, 1))
	seedRatedState(t, db, history, time.Date(thisYear, time.August, 2, 0, 0, 0, 0, time.UTC), 6, 10)
	seedRatingEvent(t, db, history, time.Date(thisYear, time.July, 2, 0, 0, 0, 0, time.UTC), 1, 10)
	seedScoredMedia(t, db, "game", "game", "Unrated Game", "completed", on(lastYear, time.September, 1))

	// Manga holds no record: it must still answer every scope with ten zeros,
	// because a missing family and an empty one are different answers.
	meta := fetchPublicScoreMeta(t, server)

	families := []string{"books", "anime", "games", "manga"}
	if len(meta.ScoreBuckets) != len(families) || len(meta.ScoreUnrated) != len(families) {
		t.Fatalf("score families = %v / %v, want exactly %v", meta.ScoreBuckets, meta.ScoreUnrated, families)
	}
	// Publish shape: every family answers "all" and every year the index offers
	// with exactly ten buckets, so a chart never reads a missing key as zero.
	indexYears := make([]string, 0, len(meta.Years))
	for _, year := range meta.Years {
		indexYears = append(indexYears, strconv.Itoa(year.Year))
	}
	for _, family := range families {
		for _, scope := range append([]string{"all"}, indexYears...) {
			buckets, ok := meta.ScoreBuckets[family][scope]
			if !ok {
				t.Fatalf("score_buckets.%s.%s is missing", family, scope)
			}
			if len(buckets) != 10 {
				t.Fatalf("score_buckets.%s.%s holds %d buckets, want 10", family, scope, len(buckets))
			}
			if _, ok := meta.ScoreUnrated[family][scope]; !ok {
				t.Fatalf("score_unrated.%s.%s is missing", family, scope)
			}
		}
	}

	thisKey, lastKey := strconv.Itoa(thisYear), strconv.Itoa(lastYear)
	// Normalisation across scales: 9.5/10 and 85/100 are 9.5 and 8.5 out of ten.
	if got := meta.ScoreBuckets["anime"][thisKey][9]; got != 1 {
		t.Errorf("score_buckets.anime.%s[9] = %d, want 1 (9.5/10)", thisKey, got)
	}
	if got := meta.ScoreBuckets["anime"][thisKey][8]; got != 1 {
		t.Errorf("score_buckets.anime.%s[8] = %d, want 1 (85/100)", thisKey, got)
	}
	// Bucket edges: a score of exactly 0 and exactly 1 share bucket 0, a
	// perfect score is bucket 9.
	if got := meta.ScoreBuckets["anime"][thisKey][0]; got != 1 {
		t.Errorf("score_buckets.anime.%s[0] = %d, want 1 (0/10)", thisKey, got)
	}
	if got := meta.ScoreBuckets["anime"][lastKey][0]; got != 1 {
		t.Errorf("score_buckets.anime.%s[0] = %d, want 1 (1/10)", lastKey, got)
	}
	if got := meta.ScoreBuckets["anime"][lastKey][9]; got != 1 {
		t.Errorf("score_buckets.anime.%s[9] = %d, want 1 (10/10)", lastKey, got)
	}
	// The same 8 out of 10 from both scales is one bucket, twice.
	if got := meta.ScoreBuckets["books"][thisKey][7]; got != 2 {
		t.Errorf("score_buckets.books.%s[7] = %d, want 2", thisKey, got)
	}
	// Unrated counting: an unrated record is not a zero-score record.
	if got := meta.ScoreUnrated["anime"][thisKey]; got != 1 {
		t.Errorf("score_unrated.anime.%s = %d, want 1", thisKey, got)
	}
	if got := meta.ScoreUnrated["books"][thisKey]; got != 1 {
		t.Errorf("score_unrated.books.%s = %d, want 1", thisKey, got)
	}
	if got := meta.ScoreBuckets["anime"][thisKey][0] + meta.ScoreBuckets["anime"][lastKey][0]; got != 1+1 {
		t.Errorf("anime zero-score buckets = %d, want 1+1; an unrated record must not be a zero score", got)
	}
	// A title counts once, at its latest rating: the history's 6/10 wins over
	// the older event's 1/10 and the title is not counted twice.
	if got := meta.ScoreBuckets["games"][thisKey][5]; got != 1 {
		t.Errorf("score_buckets.games.%s[5] = %d, want 1", thisKey, got)
	}
	if got := meta.ScoreBuckets["games"][thisKey][0]; got != 0 {
		t.Errorf("score_buckets.games.%s[0] = %d, want 0; an older rating must not count", thisKey, got)
	}
	if got := meta.ScoreBuckets["games"][thisKey][1]; got != 0 {
		t.Errorf("score_buckets.games.%s[1] = %d, want 0", thisKey, got)
	}
	// An undated record belongs to "all" and to no calendar year.
	if got := meta.ScoreBuckets["books"]["all"][4]; got != 1 {
		t.Errorf("score_buckets.books.all[4] = %d, want 1 (the undated 5/10)", got)
	}
	if got := meta.ScoreBuckets["books"][thisKey][4]; got != 0 {
		t.Errorf("score_buckets.books.%s[4] = %d, want 0; an undated record names no year", thisKey, got)
	}
	// An empty family answers zeros, not absence.
	for index, count := range meta.ScoreBuckets["manga"]["all"] {
		if count != 0 {
			t.Errorf("score_buckets.manga.all[%d] = %d, want 0", index, count)
		}
	}

	// A scope's bucket total plus its unrated count is that scope's part rows,
	// and "all" is every public record of the family, dated or not.
	partRows := func(family, year string) int {
		t.Helper()
		rows, _ := publicRows(t, server, "/public/v1/"+family+"?year="+year)
		return len(rows)
	}
	total := func(family, scope string) int {
		sum := meta.ScoreUnrated[family][scope]
		for _, count := range meta.ScoreBuckets[family][scope] {
			sum += count
		}
		return sum
	}
	for _, family := range families {
		for _, year := range meta.Years {
			key := strconv.Itoa(year.Year)
			if got, want := total(family, key), partRows(family, key); got != want {
				t.Errorf("%s?year=%s returned %d rows, its buckets plus unrated count %d", family, key, want, got)
			}
		}
		if got, want := total(family, "all"), partRows(family, strconv.Itoa(thisYear))+partRows(family, strconv.Itoa(lastYear))+partRows(family, publicScopeUndated); got != want {
			t.Errorf("%s buckets for all years count %d, its parts hold %d", family, got, want)
		}
	}

	// No per-entry score: the distribution is the only score data published,
	// so an entry carrying one means the sanitizer stopped being one.
	for _, family := range []string{"anime", "books", "games", "manga"} {
		rows, _ := publicRows(t, server, "/public/v1/"+family+"?year=undated")
		rows = append(rows, publicRowsForYear(t, server, family, thisYear)...)
		for _, row := range rows {
			for _, key := range []string{"score", "rating", "rating_scale"} {
				if _, ok := row[key]; ok {
					t.Fatalf("%s entry carries a per-title %q: %v", family, key, row)
				}
			}
		}
	}
}

// publicRowsForYear is publicRows for one calendar year of one part.
func publicRowsForYear(t *testing.T, server http.Handler, family string, year int) []map[string]any {
	t.Helper()
	rows, _ := publicRows(t, server, "/public/v1/"+family+"?year="+strconv.Itoa(year))
	return rows
}
