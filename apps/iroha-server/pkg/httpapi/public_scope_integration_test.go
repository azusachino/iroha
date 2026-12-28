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
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// stringValueOrEmpty reads a JSON string field without asserting it exists: the
// omission tests care about absence, not emptiness.
func stringValueOrEmpty(value any) string {
	text, _ := value.(string)
	return text
}

// serverLocation is the calendar timezone the integration server is configured
// with: the zone every calendar date in the public projection is filed in.
func serverLocation(t *testing.T, server http.Handler) *time.Location {
	t.Helper()
	srv, ok := server.(*Server)
	if !ok {
		t.Fatalf("server is %T, want *Server", server)
	}
	loc, err := time.LoadLocation(srv.deps.Config.Server.Timezone)
	if err != nil {
		t.Fatalf("load server timezone: %v", err)
	}
	return loc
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
	return srv.now().In(serverLocation(t, server)).Year()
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
		if got := rec.Header().Get("Cache-Control"); got == publicYearCacheControl {
			t.Fatalf("GET %s must not carry the parts' cache header", path)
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

// seedRoutedRun stores a run whose route is long enough to survive the shared
// endpoint privacy trim, attached to the raw file already in the database.
func seedRoutedRun(t *testing.T, db *gorm.DB, startedAt time.Time) {
	t.Helper()
	var raw models.RawFile
	if err := db.First(&raw).Error; err != nil {
		t.Fatalf("find raw file: %v", err)
	}
	id := uuid.New()
	if err := db.Create(&models.Activity{
		ID: id, SportType: "run", StartedAt: startedAt, Timezone: "UTC", SourceKind: "test",
		FirstRawFileID: raw.ID, CreatedAt: startedAt, UpdatedAt: startedAt,
	}).Error; err != nil {
		t.Fatalf("create activity: %v", err)
	}
	for seq, lat := range []float64{35.678, 35.681, 35.682, 35.685} {
		if err := db.Exec(`insert into tb_activity_route_points (activity_id, seq, lat, lon, geom)
			values (?, ?, ?, 139.767, ST_SetSRID(ST_MakePoint(139.767, ?), 4326)::geography)`, id, seq, lat, lat).Error; err != nil {
			t.Fatalf("create route point %d: %v", seq, err)
		}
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

	// A year returns its own routes and no other's, and the warmer fills every
	// year the archive offers before anyone asks for it.
	srv := server.(*Server)
	srv.publicCache = &publicSnapshotCache{}
	srv.publicMediaCache = &publicSnapshotCache{}
	if err := srv.warmPublic(t.Context()); err != nil {
		t.Fatalf("warm public: %v", err)
	}
	if _, ok := srv.publicCache.entries["2026"]; !ok {
		t.Fatal("warming left the imported year cold")
	}
	if _, ok := srv.publicMediaCache.entries["2026"]; !ok {
		t.Fatal("warming left the imported year's media cold")
	}
	seedRoutedRun(t, db, time.Date(2025, time.May, 1, 12, 0, 0, 0, time.UTC))
	for year, want := range map[string]int{"2025": 1, "2024": 0} {
		lines, err := srv.deps.ActivityService.RouteLines(year)
		if err != nil {
			t.Fatalf("route lines %s: %v", year, err)
		}
		if len(lines) != want {
			t.Fatalf("route lines %s = %d, want %d", year, len(lines), want)
		}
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

// familyCounts is one meta object's per-family record count, as published.
type familyCounts struct {
	Books int `json:"books"`
	Anime int `json:"anime"`
	Games int `json:"games"`
	Manga int `json:"manga"`
}

func (c familyCounts) of(family string) int {
	switch family {
	case "books":
		return c.Books
	case "anime":
		return c.Anime
	case "games":
		return c.Games
	case "manga":
		return c.Manga
	default:
		panic("unknown media family " + family)
	}
}

// TestIntegrationPublicMetaCountsMatchParts proves the archive's index and the
// parts it indexes describe the same rows: meta.undated[f] equals
// len(<part>?year=undated) and meta.years[y][f] equals len(<part>?year=y) for
// every family, including a stored media type that belongs to no published
// family. The counts and the parts must share one definition of a public
// record, or a family advertises a group the part cannot serve.
func TestIntegrationPublicMetaCountsMatchParts(t *testing.T) {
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
	precision := func(value *time.Time) string {
		if value == nil {
			return ""
		}
		return "day"
	}
	// entry seeds one media item with the given reading state. A nil date means
	// the source never recorded a usable one, which is what makes it undated.
	entry := func(kind, mediaType, title, status, unit string, hidden bool, startedOn, completedOn *time.Time) {
		itemID := seedItem(t, db, seedWork(t, db, kind), mediaType, title)
		if err := db.Exec(`insert into tb_media_progress (media_item_id, status, unit, position, total,
			hidden_from_continue, started_on_value, started_on_precision, completed_on_value,
			completed_on_precision, last_update_at, updated_at)
			values (?, ?, ?, 1, 12, ?, ?, ?, ?, ?, ?, ?)`,
			itemID, status, unit, hidden,
			startedOn, precision(startedOn), completedOn, precision(completedOn),
			time.Date(thisYear, time.June, 1, 0, 0, 0, 0, time.UTC), time.Now().UTC()).Error; err != nil {
			t.Fatalf("seed %s progress: %v", title, err)
		}
	}

	// Books — public once completed, so an undated completion is the undated
	// bucket, a started-only one is dated by its start, and reading or planned
	// books are not public at all.
	entry("book", "book", "Undated Book", "completed", "", false, nil, nil)
	entry("book", "book", "This Year Book", "completed", "", false, nil, on(thisYear, time.May, 1))
	entry("book", "book", "Started Only Book", "completed", "", false, on(thisYear, time.April, 1), nil)
	entry("book", "book", "Last Year Book", "completed", "", false, nil, on(lastYear, time.May, 1))
	entry("book", "book", "Reading Book", "in_progress", "", false, nil, nil)
	entry("book", "book", "Planned Book", "planned", "", false, nil, nil)

	// Anime — active in-progress records are public, a paused one (in progress
	// but hidden from the continue shelf) is not, and a planned one never is.
	entry("anime", "anime_season", "Undated Season", "in_progress", "episode", false, nil, nil)
	entry("anime", "anime_season", "Paused Season", "in_progress", "episode", true, nil, nil)
	entry("anime", "anime_season", "Planned Season", "planned", "episode", false, nil, nil)
	entry("anime", "movie", "Undated Movie", "completed", "", false, nil, nil)
	entry("anime", "movie", "This Year Movie", "completed", "", false, nil, on(thisYear, time.February, 1))
	entry("anime", "ova", "Started Anime", "completed", "episode", false, on(thisYear, time.March, 1), nil)
	entry("anime", "ova", "Last Year OVA", "completed", "episode", false, nil, on(lastYear, time.June, 1))
	// Stored types outside every published family: Bangumi subjects map to music
	// and real items. They belong to no archive family, so no part serves them
	// and no count may claim them either.
	entry("music", "music", "Undated Album", "completed", "", false, nil, nil)
	entry("real", "real", "Undated Place", "completed", "", false, nil, nil)
	entry("music", "music", "This Year Album", "completed", "", false, nil, on(thisYear, time.August, 1))

	// Manga — light novels and one-shots share the manga part's type list.
	entry("manga", "manga", "Undated Manga", "completed", "volume", false, nil, nil)
	entry("manga", "manga", "Reading Manga", "in_progress", "volume", false, nil, nil)
	entry("manga", "manga", "Planned Manga", "planned", "volume", false, nil, nil)
	entry("manga", "one_shot", "This Year One Shot", "completed", "chapter", false, nil, on(thisYear, time.January, 1))
	entry("manga", "light_novel", "Hidden Novel", "in_progress", "volume", true, nil, nil)

	// Games — completed or actively played are public, a paused one is not.
	entry("game", "game", "Undated Game", "completed", "", false, nil, nil)
	entry("game", "game", "Playing Game", "in_progress", "", false, nil, nil)
	entry("game", "game", "Paused Game", "in_progress", "", true, nil, nil)
	entry("game", "game", "This Year Game", "completed", "", false, nil, on(thisYear, time.July, 1))

	rec := publicGet(t, server, "/public/v1/meta")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET meta = %d %s", rec.Code, rec.Body.String())
	}
	var meta struct {
		Undated familyCounts `json:"undated"`
		Years   []struct {
			Year int `json:"year"`
			familyCounts
		} `json:"years"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode meta: %v", err)
	}

	families := []string{"books", "anime", "games", "manga"}
	// The public set the seeds describe, worked out by hand from the rules
	// above: equality alone cannot catch a count and a part that are both wrong.
	wantUndated := familyCounts{Books: 1, Anime: 2, Games: 2, Manga: 2}
	wantThisYear := familyCounts{Books: 2, Anime: 2, Games: 1, Manga: 1}
	wantLastYear := familyCounts{Books: 1, Anime: 1}
	for _, family := range families {
		if got, want := meta.Undated.of(family), wantUndated.of(family); got != want {
			t.Errorf("meta.undated.%s = %d, want %d", family, got, want)
		}
	}

	partRows := func(family, year string) int {
		t.Helper()
		rows, _ := publicRows(t, server, "/public/v1/"+family+"?year="+year)
		return len(rows)
	}
	for _, family := range families {
		part := partRows(family, publicScopeUndated)
		if part != meta.Undated.of(family) {
			t.Errorf("%s?year=undated returned %d rows, meta.undated.%s says %d",
				family, part, family, meta.Undated.of(family))
		}
	}

	byYear := map[int]familyCounts{}
	for _, year := range meta.Years {
		byYear[year.Year] = year.familyCounts
	}
	for _, year := range []int{thisYear, lastYear} {
		want := wantThisYear
		if year == lastYear {
			want = wantLastYear
		}
		for _, family := range families {
			if got, wantCount := byYear[year].of(family), want.of(family); got != wantCount {
				t.Errorf("meta.years[%d].%s = %d, want %d", year, family, got, wantCount)
			}
			part := partRows(family, strconv.Itoa(year))
			if part != byYear[year].of(family) {
				t.Errorf("%s?year=%d returned %d rows, meta.years[%d].%s says %d",
					family, year, part, year, family, byYear[year].of(family))
			}
		}
	}
}

// seedProviderRecordedAt writes the provider's own list-entry time for an item,
// which is what tb_media_state_history.provider_recorded_at records: AniList's
// MediaList.updatedAt, never an Iroha timestamp.
func seedProviderRecordedAt(t *testing.T, db *gorm.DB, itemID uuid.UUID, sourceKind string, at time.Time) {
	t.Helper()
	if err := db.Exec(`insert into tb_media_state_history (id, media_item_id, source_kind, observed_at,
		time_basis, change_kind, state_fingerprint, provider_recorded_at, created_at)
		values (?, ?, ?, ?, 'provider_recorded', 'snapshot', ?, ?, ?)`,
		uuid.New(), itemID, sourceKind, time.Now().UTC(), uuid.NewString(), at, time.Now().UTC()).Error; err != nil {
		t.Fatalf("seed provider recorded time: %v", err)
	}
}

// prefersDateFields seeds one item whose progress carries the given partial
// dates. A nil date is undated at that field; precision follows the value.
func seedPartialDates(t *testing.T, db *gorm.DB, itemID uuid.UUID, status string, startedOn, completedOn *time.Time, startedPrecision, completedPrecision string) {
	t.Helper()
	if err := db.Exec(`insert into tb_media_progress (media_item_id, status, started_on_value,
		started_on_precision, completed_on_value, completed_on_precision, updated_at)
		values (?, ?, ?, ?, ?, ?, ?)`,
		itemID, status, startedOn, startedPrecision, completedOn, completedPrecision, time.Now().UTC()).Error; err != nil {
		t.Fatalf("seed partial dates: %v", err)
	}
}

// TestIntegrationPublicMediaDatesResolveCompletionThenStartThenListUpdate proves
// the archive's resolution order: a completion date wins at any precision, then
// a start date, then the provider's own list-entry time, published as a logged
// date so a reader can tell it from a finished one. Only a record with none of
// the three is undated, and each of the three is filed in the year its date
// falls in.
func TestIntegrationPublicMediaDatesResolveCompletionThenStartThenListUpdate(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	thisYear := serverYear(t, server)
	lastYear := thisYear - 1
	at := func(year int, month time.Month, day int) *time.Time {
		value := time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
		return &value
	}

	coarse := seedItem(t, db, seedWork(t, db, "anime"), "anime_season", "Coarse Finish")
	seedPartialDates(t, db, coarse, "completed", nil, at(thisYear, time.May, 1), "", "month")
	startOnly := seedItem(t, db, seedWork(t, db, "manga"), "manga", "Coarse Start")
	seedPartialDates(t, db, startOnly, "completed", at(lastYear, time.January, 1), nil, "year", "")
	logged := seedItem(t, db, seedWork(t, db, "anime"), "anime_season", "Logged Only")
	seedPartialDates(t, db, logged, "in_progress", nil, nil, "", "")
	seedProviderRecordedAt(t, db, logged, "anilist", time.Date(thisYear, time.April, 2, 10, 0, 0, 0, time.UTC))
	truly := seedItem(t, db, seedWork(t, db, "game"), "game", "Truly Undated")
	seedPartialDates(t, db, truly, "completed", nil, nil, "", "")

	rowOf := func(t *testing.T, path, title string) map[string]any {
		t.Helper()
		for _, row := range mustPublicRows(t, server, path) {
			if stringValueOrEmpty(row["title"]) == title {
				return row
			}
		}
		t.Fatalf("%s returned no row %q", path, title)
		return nil
	}

	finished := rowOf(t, "/public/v1/anime?year="+strconv.Itoa(thisYear), "Coarse Finish")
	if got := stringValueOrEmpty(finished["date_precision"]); got != "month" {
		t.Fatalf("coarse finish date_precision = %q, want month", got)
	}
	if got := stringValueOrEmpty(finished["date_basis"]); got != "completed" {
		t.Fatalf("coarse finish date_basis = %q, want completed", got)
	}
	if got := stringValueOrEmpty(finished["date"]); got != time.Date(thisYear, time.May, 1, 0, 0, 0, 0, time.UTC).Format("2006-01-02") {
		t.Fatalf("coarse finish date = %q", got)
	}
	if _, present := finished["finished_at"]; present {
		t.Fatalf("a month-precision date must not publish a finished_at: %v", finished)
	}

	started := rowOf(t, "/public/v1/manga?year="+strconv.Itoa(lastYear), "Coarse Start")
	if got := stringValueOrEmpty(started["date_precision"]); got != "year" {
		t.Fatalf("coarse start date_precision = %q, want year", got)
	}
	if got := stringValueOrEmpty(started["date_basis"]); got != "started" {
		t.Fatalf("coarse start date_basis = %q, want started", got)
	}

	providerLogged := rowOf(t, "/public/v1/anime?year="+strconv.Itoa(thisYear), "Logged Only")
	if got := stringValueOrEmpty(providerLogged["date_basis"]); got != "list_updated" {
		t.Fatalf("logged date_basis = %q, want list_updated", got)
	}
	if got := stringValueOrEmpty(providerLogged["date_precision"]); got != "day" {
		t.Fatalf("logged date_precision = %q, want day", got)
	}
	if got := stringValueOrEmpty(providerLogged["date"]); got != time.Date(thisYear, time.April, 2, 0, 0, 0, 0, time.UTC).Format("2006-01-02") {
		t.Fatalf("logged date = %q, want the provider's record day", got)
	}

	undated := mustPublicRows(t, server, "/public/v1/games?year=undated")
	if len(undated) != 1 || stringValueOrEmpty(undated[0]["title"]) != "Truly Undated" {
		t.Fatalf("undated games = %v, want only the record with no date at all", undated)
	}
	if _, present := undated[0]["date"]; present {
		t.Fatalf("an undated row must publish no date: %v", undated[0])
	}
	for _, part := range []string{"anime", "manga"} {
		if rows := mustPublicRows(t, server, "/public/v1/"+part+"?year=undated"); len(rows) != 0 {
			t.Fatalf("%s?year=undated = %v, want none: every %s record has a date now", part, rows, part)
		}
	}

	// The counts must keep describing the parts they index: meta counts the same
	// rows the new resolution order files.
	rec := publicGet(t, server, "/public/v1/meta")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET meta = %d %s", rec.Code, rec.Body.String())
	}
	var meta struct {
		Undated familyCounts `json:"undated"`
		Years   []struct {
			Year int `json:"year"`
			familyCounts
		} `json:"years"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode meta: %v", err)
	}
	byYear := map[int]familyCounts{}
	for _, year := range meta.Years {
		byYear[year.Year] = year.familyCounts
	}
	if got := byYear[thisYear]; got.Anime != 2 || got.Manga != 0 {
		t.Fatalf("meta.years[%d] = %+v, want the coarse and logged anime only", thisYear, got)
	}
	if got := byYear[lastYear]; got.Manga != 1 || got.Anime != 0 {
		t.Fatalf("meta.years[%d] = %+v, want the coarse start manga only", lastYear, got)
	}
	if meta.Undated.Games != 1 || meta.Undated.Anime != 0 || meta.Undated.Manga != 0 {
		t.Fatalf("meta.undated = %+v, want one game and nothing else", meta.Undated)
	}
	// Every count must equal the part it indexes, for every family, every year
	// the index lists and the undated bucket: the new resolution order must not
	// file a row under a year its part does not serve.
	families := []string{"books", "anime", "games", "manga"}
	for _, family := range families {
		undatedRows := mustPublicRows(t, server, "/public/v1/"+family+"?year="+publicScopeUndated)
		if len(undatedRows) != meta.Undated.of(family) {
			t.Fatalf("%s?year=undated returned %d rows, meta.undated.%s says %d",
				family, len(undatedRows), family, meta.Undated.of(family))
		}
		for _, year := range meta.Years {
			rows := mustPublicRows(t, server, "/public/v1/"+family+"?year="+strconv.Itoa(year.Year))
			if len(rows) != year.of(family) {
				t.Fatalf("%s?year=%d returned %d rows, meta says %d", family, year.Year, len(rows), year.of(family))
			}
		}
	}
}

// TestIntegrationPublicMediaFilesProviderRecordedAtInServerTimezone proves a
// provider's list-entry instant is filed by its calendar date in the server's
// configured zone, not by its UTC date: a record recorded at 05:00 on January
// 1st in the server's zone is still December 31st in UTC, and must belong to the
// new year -- in its part, in the year index and out of the undated bucket.
func TestIntegrationPublicMediaFilesProviderRecordedAtInServerTimezone(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	loc := serverLocation(t, server)
	thisYear := serverYear(t, server)
	lastYear := strconv.Itoa(thisYear - 1)

	logged := seedItem(t, db, seedWork(t, db, "anime"), "anime_season", "New Year Logged")
	seedPartialDates(t, db, logged, "in_progress", nil, nil, "", "")
	// 05:00 on New Year's Day in the server's zone; the previous year in UTC.
	seedProviderRecordedAt(t, db, logged, "anilist", time.Date(thisYear, time.January, 1, 5, 0, 0, 0, loc))

	rows := mustPublicRows(t, server, "/public/v1/anime?year="+strconv.Itoa(thisYear))
	if len(rows) != 1 || stringValueOrEmpty(rows[0]["title"]) != "New Year Logged" {
		t.Fatalf("anime?year=%d = %v, want the record the server's zone files there", thisYear, rows)
	}
	if got, want := stringValueOrEmpty(rows[0]["date"]), strconv.Itoa(thisYear)+"-01-01"; got != want {
		t.Fatalf("logged date = %q, want %q", got, want)
	}
	if got := stringValueOrEmpty(rows[0]["date_basis"]); got != "list_updated" {
		t.Fatalf("logged date_basis = %q, want list_updated", got)
	}
	if rows := mustPublicRows(t, server, "/public/v1/anime?year="+lastYear); len(rows) != 0 {
		t.Fatalf("anime?year=%s = %v: the UTC calendar date must not pull the record back a year", lastYear, rows)
	}
	if rows := mustPublicRows(t, server, "/public/v1/anime?year="+publicScopeUndated); len(rows) != 0 {
		t.Fatalf("anime?year=undated = %v, want none: the provider recorded a time", rows)
	}

	rec := publicGet(t, server, "/public/v1/meta")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET meta = %d %s", rec.Code, rec.Body.String())
	}
	var meta struct {
		Undated familyCounts `json:"undated"`
		Years   []struct {
			Year int `json:"year"`
			familyCounts
		} `json:"years"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode meta: %v", err)
	}
	byYear := map[int]familyCounts{}
	for _, year := range meta.Years {
		byYear[year.Year] = year.familyCounts
	}
	if got := byYear[thisYear].Anime; got != 1 {
		t.Fatalf("meta.years[%d].anime = %d, want 1: the year index must file the record where its part does", thisYear, got)
	}
	if got := byYear[thisYear-1].Anime; got != 0 {
		t.Fatalf("meta.years[%d].anime = %d, want 0", thisYear-1, got)
	}
	if got := meta.Undated.Anime; got != 0 {
		t.Fatalf("meta.undated.anime = %d, want 0: the record is dated", got)
	}
}

// mustPublicRows is publicRows with the status check already applied.
func mustPublicRows(t *testing.T, server http.Handler, path string) []map[string]any {
	t.Helper()
	rows, _ := publicRows(t, server, path)
	return rows
}

// TestIntegrationPublicMediaOrdersCoarseDatesLastInTheirPeriod proves a coarse
// date sorts at the end of its own month or year: newest first, so a record
// dated only "May 2024" reads after a day-dated May record, and one dated only
// "2024" reads before every other 2024 record.
func TestIntegrationPublicMediaOrdersCoarseDatesLastInTheirPeriod(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	thisYear := serverYear(t, server)
	entered := func(title string, value time.Time, precision string) {
		item := seedItem(t, db, seedWork(t, db, "anime"), "anime_season", title)
		seedPartialDates(t, db, item, "completed", nil, &value, "", precision)
	}
	entered("Day Early May", time.Date(thisYear, time.May, 3, 0, 0, 0, 0, time.UTC), "day")
	entered("Day Late May", time.Date(thisYear, time.May, 24, 0, 0, 0, 0, time.UTC), "day")
	entered("Month Only", time.Date(thisYear, time.May, 1, 0, 0, 0, 0, time.UTC), "month")
	entered("Year Only", time.Date(thisYear, time.January, 1, 0, 0, 0, 0, time.UTC), "year")

	rows := mustPublicRows(t, server, "/public/v1/anime?year="+strconv.Itoa(thisYear))
	got := make([]string, 0, len(rows))
	for _, row := range rows {
		got = append(got, stringValueOrEmpty(row["title"]))
	}
	want := []string{"Year Only", "Month Only", "Day Late May", "Day Early May"}
	if len(got) != len(want) {
		t.Fatalf("anime order = %v, want %v", got, want)
	}
	for index := range want {
		if got[index] != want[index] {
			t.Fatalf("anime order = %v, want %v", got, want)
		}
	}
}

// TestIntegrationPublicMediaBooksKeepDayPrecisionDating proves a book is filed
// under the same date the reading tab lists it by: its day-precision completion
// day, else its day-precision start day, else no date at all. A book whose only
// date is the provider's list-entry instant, and a book whose completion the
// source recorded at month precision, therefore belong to the undated group and
// to no year part, while the same provider instant still dates an anime.
func TestIntegrationPublicMediaBooksKeepDayPrecisionDating(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	thisYear := serverYear(t, server)
	recordedAt := time.Date(thisYear, time.April, 2, 10, 0, 0, 0, time.UTC)

	// A completed book the source logged but never dated: the provider recorded
	// a list-entry time, which the reading tab cannot show as a completion.
	loggedBook := seedItem(t, db, seedWork(t, db, "book"), "book", "Logged Book")
	seedBookProgress(t, db, loggedBook, "completed", nil, nil)
	seedProviderRecordedAt(t, db, loggedBook, "hardcover", recordedAt)
	// A completed book whose completion the source knew only to the month.
	may := time.Date(thisYear, time.May, 1, 0, 0, 0, 0, time.UTC)
	coarseBook := seedItem(t, db, seedWork(t, db, "book"), "book", "Coarse Finish Book")
	seedPartialDates(t, db, coarseBook, "completed", nil, &may, "", "month")
	// The same kind of logged-only record in a family that publishes a logged
	// date: it stays dated by it.
	loggedAnime := seedItem(t, db, seedWork(t, db, "anime"), "anime_season", "Logged Anime")
	seedPartialDates(t, db, loggedAnime, "in_progress", nil, nil, "", "")
	seedProviderRecordedAt(t, db, loggedAnime, "anilist", recordedAt)

	titles := func(rows []map[string]any) map[string]bool {
		found := make(map[string]bool, len(rows))
		for _, row := range rows {
			found[stringValueOrEmpty(row["title"])] = true
		}
		return found
	}

	undatedBooks := titles(mustPublicRows(t, server, "/public/v1/books?year="+publicScopeUndated))
	for _, title := range []string{"Logged Book", "Coarse Finish Book"} {
		if !undatedBooks[title] {
			t.Fatalf("books?year=undated = %v, want %q: the reading tab lists neither a logged time nor a coarse date as a completion",
				undatedBooks, title)
		}
	}
	if len(undatedBooks) != 2 {
		t.Fatalf("books?year=undated = %v, want only the two books with no day-precision date", undatedBooks)
	}
	if rows := mustPublicRows(t, server, "/public/v1/books?year="+strconv.Itoa(thisYear)); len(rows) != 0 {
		t.Fatalf("books?year=%d = %v, want none: neither book has a day-precision date in %d", thisYear, rows, thisYear)
	}

	datedAnime := mustPublicRows(t, server, "/public/v1/anime?year="+strconv.Itoa(thisYear))
	if len(datedAnime) != 1 || stringValueOrEmpty(datedAnime[0]["title"]) != "Logged Anime" {
		t.Fatalf("anime?year=%d = %v, want the logged record the provider's time files there", thisYear, datedAnime)
	}
	if got := stringValueOrEmpty(datedAnime[0]["date_basis"]); got != "list_updated" {
		t.Fatalf("logged anime date_basis = %q, want list_updated", got)
	}
	if rows := mustPublicRows(t, server, "/public/v1/anime?year="+publicScopeUndated); len(rows) != 0 {
		t.Fatalf("anime?year=undated = %v, want none: the provider recorded a time", rows)
	}

	rec := publicGet(t, server, "/public/v1/meta")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET meta = %d %s", rec.Code, rec.Body.String())
	}
	var meta struct {
		Undated familyCounts `json:"undated"`
		Years   []struct {
			Year int `json:"year"`
			familyCounts
		} `json:"years"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &meta); err != nil {
		t.Fatalf("decode meta: %v", err)
	}
	if meta.Undated.Books != 2 {
		t.Fatalf("meta.undated.books = %d, want 2: a logged or coarse book is not listed under a year", meta.Undated.Books)
	}
	if meta.Undated.Anime != 0 {
		t.Fatalf("meta.undated.anime = %d, want 0: the provider recorded a time", meta.Undated.Anime)
	}
	byYear := map[int]familyCounts{}
	for _, year := range meta.Years {
		byYear[year.Year] = year.familyCounts
	}
	if got := byYear[thisYear]; got.Books != 0 || got.Anime != 1 {
		t.Fatalf("meta.years[%d] = %+v, want the logged anime only", thisYear, got)
	}
	// The index must still describe exactly the rows its parts serve.
	for _, year := range meta.Years {
		rows := mustPublicRows(t, server, "/public/v1/books?year="+strconv.Itoa(year.Year))
		if len(rows) != year.Books {
			t.Fatalf("books?year=%d returned %d rows, meta says %d", year.Year, len(rows), year.Books)
		}
	}
}
