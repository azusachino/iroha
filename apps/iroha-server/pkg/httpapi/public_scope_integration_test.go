//go:build integration

package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"

	imports "github.com/azusachino/iroha/apps/iroha-imports"
)

// stringValueOrEmpty reads a JSON string field without asserting it exists: the
// omission tests care about absence, not emptiness.
func stringValueOrEmpty(value any) string {
	text, _ := value.(string)
	return text
}

// serverYear is the calendar year the integration server's pinned clock reports
// in its own timezone. The server sets a fixed 2099 date so other tests can use
// a stable window; scope assertions must use the same clock, not the wall clock.
func serverYear(t *testing.T, server http.Handler) int {
	t.Helper()
	srv, ok := server.(*Server)
	if !ok {
		t.Fatalf("server is %T, want *Server", server)
	}
	loc, err := time.LoadLocation(srv.deps.Config.Server.Timezone)
	if err != nil {
		t.Fatalf("load server timezone: %v", err)
	}
	return srv.now().In(loc).Year()
}

func publicRows(t *testing.T, server http.Handler, path string) ([]map[string]any, string) {
	t.Helper()
	rec := publicGet(t, server, path)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, rec.Code, rec.Body.String())
	}
	var rows []map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &rows); err != nil {
		t.Fatalf("decode %s: %v", path, err)
	}
	return rows, rec.Header().Get("ETag")
}

// TestIntegrationPublicMediaPartsScopeByYear proves ?year= narrows each media
// part, that the default is the current calendar year rather than every year,
// and that undated records get their own bucket instead of disappearing.
func TestIntegrationPublicMediaPartsScopeByYear(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	thisYear := serverYear(t, server)
	recent := time.Date(thisYear, time.March, 1, 12, 0, 0, 0, time.UTC)
	older := time.Date(thisYear-1, time.June, 2, 12, 0, 0, 0, time.UTC)
	book := func(title string, completedOn *time.Time) {
		seedBookProgress(t, db, seedItem(t, db, seedWork(t, db, "book"), "book", title), "completed", completedOn, nil)
	}
	book("This Year Book", &recent)
	book("Last Year Book", &older)
	book("Undated Book", nil)

	count := func(t *testing.T, path string) (int, string) {
		t.Helper()
		rows, etag := publicRows(t, server, path)
		return len(rows), etag
	}

	if got, _ := count(t, "/public/v1/books"); got != 1 {
		t.Fatalf("default scope must be the server's current year only, got %d books", got)
	}
	if got, _ := count(t, "/public/v1/books?year="+strconv.Itoa(thisYear-1)); got != 1 {
		t.Fatalf("previous year = %d books, want 1", got)
	}
	if got, _ := count(t, "/public/v1/books?year=undated"); got != 1 {
		t.Fatalf("undated = %d books, want 1", got)
	}

	// Each representation carries its own validator: a year change must not be
	// served a cached body from another year.
	_, thisTag := count(t, "/public/v1/books")
	_, previousTag := count(t, "/public/v1/books?year="+strconv.Itoa(thisYear-1))
	if thisTag == "" || thisTag == previousTag {
		t.Fatalf("year scopes share a validator: %q vs %q", thisTag, previousTag)
	}

	rec := publicGet(t, server, "/public/v1/meta")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET meta = %d %s", rec.Code, rec.Body.String())
	}
	var meta struct {
		Years []struct {
			Year  int `json:"year"`
			Books int `json:"books"`
		} `json:"years"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode meta: %v", err)
	}
	seen := map[int]int{}
	for _, year := range meta.Years {
		seen[year.Year] = year.Books
	}
	if seen[thisYear] != 1 || seen[thisYear-1] != 1 {
		t.Fatalf("meta.years = %v, want one book in %d and one in %d", meta.Years, thisYear, thisYear-1)
	}
	if meta.Years[0].Year < meta.Years[len(meta.Years)-1].Year {
		t.Fatalf("meta.years must be newest first: %v", meta.Years)
	}

	for _, path := range []string{
		"/public/v1/books?year=all",
		"/public/v1/books?year=nope",
		"/public/v1/books?year=26",
		"/public/v1/books?year=1800",
		"/public/v1/activities?year=undated",
		"/public/v1/routes?year=undated",
		"/public/v1/summary?year=undated",
	} {
		rec := publicGet(t, server, path)
		if rec.Code != http.StatusBadRequest || rec.Header().Get("ETag") != "" {
			t.Fatalf("GET %s = %d %v, want 400 without a validator", path, rec.Code, rec.Header())
		}
		if got := rec.Header().Get("Cache-Control"); got == publicCacheControl {
			t.Fatalf("GET %s must not be publicly cacheable", path)
		}
	}
}

// TestIntegrationPublicMediaOrdersNewestCompletionFirst proves the order inside
// one year follows the completion date, most recent first, not the update time.
func TestIntegrationPublicMediaOrdersNewestCompletionFirst(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	thisYear := serverYear(t, server)
	for title, day := range map[string]int{"January": 1, "March": 3, "September": 9} {
		finished := time.Date(thisYear, time.Month(day), 15, 12, 0, 0, 0, time.UTC)
		item := seedItem(t, db, seedWork(t, db, "anime"), "anime_season", title)
		// last_update_at is deliberately identical for all three, so only the
		// completion date can decide the order.
		seedMediaProgress(t, db, item, "completed", "episode", nil, nil, false, time.Date(thisYear, time.December, 1, 0, 0, 0, 0, time.UTC))
		if err := db.Exec(`update tb_media_progress set completed_on_value = ?, completed_on_precision = 'day' where media_item_id = ?`, finished, item).Error; err != nil {
			t.Fatalf("date the progress row: %v", err)
		}
	}

	rows, _ := publicRows(t, server, "/public/v1/anime?year="+strconv.Itoa(thisYear))
	got := make([]string, 0, len(rows))
	for _, row := range rows {
		got = append(got, stringValueOrEmpty(row["title"]))
	}
	want := []string{"September", "March", "January"}
	if len(got) != len(want) {
		t.Fatalf("anime order = %v, want %v", got, want)
	}
	for index := range want {
		if got[index] != want[index] {
			t.Fatalf("anime order = %v, want %v", got, want)
		}
	}
}

// TestIntegrationPublicMediaPublishesOriginalTitle proves the work's native
// title ships beside the resolved item title, and is omitted rather than
// guessed when the work records none.
func TestIntegrationPublicMediaPublishesOriginalTitle(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	work := seedWork(t, db, "manga")
	withNative := seedItem(t, db, work, "manga", "Translated Name")
	if err := db.Exec(`update tb_media_works set original_title = ? where id = ?`, "原作の題名", work).Error; err != nil {
		t.Fatalf("set original title: %v", err)
	}
	withoutNative := seedItem(t, db, seedWork(t, db, "manga"), "light_novel", "Only Name")
	f := func(v float64) *float64 { return &v }
	seedMediaProgress(t, db, withNative, "in_progress", "volume", f(3), nil, false, time.Now().UTC())
	seedMediaProgress(t, db, withoutNative, "in_progress", "volume", f(1), nil, false, time.Now().UTC())

	rows, _ := publicRows(t, server, "/public/v1/manga?year=undated")
	if len(rows) != 2 {
		t.Fatalf("manga rows = %v, want the two seeded items", rows)
	}
	byTitle := map[string]map[string]any{}
	for _, row := range rows {
		byTitle[stringValueOrEmpty(row["title"])] = row
	}
	if got := stringValueOrEmpty(byTitle["Translated Name"]["original_title"]); got != "原作の題名" {
		t.Fatalf("original_title = %q, want the recorded native title", got)
	}
	if _, present := byTitle["Only Name"]["original_title"]; present {
		t.Fatalf("missing native title must be omitted, not empty: %v", byTitle["Only Name"])
	}
}

// TestIntegrationPublicActivityPartsScopeByYear proves the activity-derived
// parts narrow with the same parameter: a year with no activities returns no
// rows and no route features, while every year still returns the import.
func TestIntegrationPublicActivityPartsScopeByYear(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	rawID := uploadRawFile(t, server, "run.gpx", "gpx", "cli", validGPX())
	var importID string
	requestJSON(t, server, http.MethodPost, "/api/v1/imports", `{"raw_file_id":"`+rawID+`","parser_kind":"gpx"}`, http.StatusAccepted, func(body map[string]any) {
		importID = stringValue(t, body, "id")
	})
	waitForImportStatus(t, server, importID, imports.StatusCompleted)

	activitiesIn := func(year string) int {
		t.Helper()
		rows, _ := publicRows(t, server, "/public/v1/activities?year="+year)
		return len(rows)
	}
	featuresIn := func(year string) int {
		t.Helper()
		rec := httptest.NewRecorder()
		server.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/public/v1/routes?year="+year, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("routes %s = %d %s", year, rec.Code, rec.Body.String())
		}
		var collection struct {
			Features []map[string]any `json:"features"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &collection); err != nil {
			t.Fatalf("decode routes %s: %v", year, err)
		}
		return len(collection.Features)
	}

	// The GPX fixture is dated 2026-07-07, which is deliberately not the
	// server's pinned clock year: the scope, not the clock, decides.
	if got := activitiesIn("2026"); got == 0 {
		t.Fatal("the year the import belongs to must return it")
	}
	if got := activitiesIn("1900"); got != 0 {
		t.Fatalf("an empty year returned %d activities", got)
	}
	if got := featuresIn("1900"); got != 0 {
		t.Fatalf("an empty year returned %d route features", got)
	}
}

// TestIntegrationPublicMetaCountsUndatedRecords proves meta.undated counts only
// public, undated records, per family, with the same status rules each media
// part publishes by: a hidden in-progress record and a planned one are not
// public, a dated one is not undated, and a family with none reads zero.
func TestIntegrationPublicMetaCountsUndatedRecords(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	thisYear := serverYear(t, server)
	dated := time.Date(thisYear, time.May, 1, 12, 0, 0, 0, time.UTC)
	book := func(title, status string, completedOn *time.Time) {
		seedBookProgress(t, db, seedItem(t, db, seedWork(t, db, "book"), "book", title), status, completedOn, nil)
	}
	entry := func(kind, mediaType, title, status string, hidden bool) {
		item := seedItem(t, db, seedWork(t, db, kind), mediaType, title)
		seedMediaProgress(t, db, item, status, "episode", nil, nil, hidden, time.Date(thisYear, time.June, 1, 0, 0, 0, 0, time.UTC))
	}

	// Books: one undated completion is public; a dated one belongs to a year and
	// a planned one is not public at all.
	book("Undated Book", "completed", nil)
	book("Dated Book", "completed", &dated)
	book("Planned Book", "planned", nil)
	// Anime: an in-progress record is public, a hidden one is not.
	entry("anime", "anime_season", "Undated Anime", "in_progress", false)
	entry("anime", "anime_season", "Hidden Anime", "in_progress", true)
	// Manga: light novels share the manga family, as they do in the year index.
	entry("manga", "light_novel", "Undated Novel", "completed", false)
	// Games: no record at all, so the family must read zero, not be missing.

	rec := publicGet(t, server, "/public/v1/meta")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET meta = %d %s", rec.Code, rec.Body.String())
	}
	var meta struct {
		Undated *struct {
			Books int `json:"books"`
			Anime int `json:"anime"`
			Games int `json:"games"`
			Manga int `json:"manga"`
		} `json:"undated"`
		Years []struct {
			Year int `json:"year"`
		} `json:"years"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode meta: %v", err)
	}
	if meta.Undated == nil {
		t.Fatal("meta.undated must be published, even when every count is zero")
	}
	want := struct{ Books, Anime, Games, Manga int }{Books: 1, Anime: 1, Games: 0, Manga: 1}
	got := struct{ Books, Anime, Games, Manga int }{
		meta.Undated.Books, meta.Undated.Anime, meta.Undated.Games, meta.Undated.Manga,
	}
	if got != want {
		t.Fatalf("meta.undated = %+v, want %+v", got, want)
	}
	for _, year := range meta.Years {
		if year.Year < 1 {
			t.Fatalf("meta.years holds a non-year row %d: undated records belong in meta.undated", year.Year)
		}
	}
}
