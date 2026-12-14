//go:build integration

package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func seedMediaProgress(t *testing.T, db *gorm.DB, itemID uuid.UUID, status, unit string, position, total *float64, hidden bool, lastUpdate time.Time) {
	t.Helper()
	if err := db.Exec(`insert into tb_media_progress (media_item_id, status, unit, position, total, hidden_from_continue, last_update_at, updated_at)
		values (?, ?, ?, ?, ?, ?, ?, ?)`, itemID, status, unit, position, total, hidden, lastUpdate, time.Now().UTC()).Error; err != nil {
		t.Fatalf("seed media progress: %v", err)
	}
}

func publicMediaList(t *testing.T, server http.Handler, part string) (*httptest.ResponseRecorder, []map[string]any) {
	t.Helper()
	rec := publicGet(t, server, "/public/v1/"+part+"?year=undated")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET %s = %d %s", part, rec.Code, rec.Body.String())
	}
	var rows []map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &rows); err != nil {
		t.Fatalf("decode %s: %v", part, err)
	}
	return rec, rows
}

// TestIntegrationPublicAnimeAndGamesAreSanitizedAndRevisionFresh drives the
// anime and games parts: completed and active in-progress items appear, paused,
// planned and abandoned ones do not, and only allowlisted fields ship.
func TestIntegrationPublicAnimeAndGamesAreSanitizedAndRevisionFresh(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	older := time.Date(2025, 1, 2, 3, 0, 0, 0, time.UTC)
	recent := time.Date(2026, 11, 12, 1, 22, 14, 0, time.UTC)
	f := func(v float64) *float64 { return &v }
	item := func(kind, mediaType, title string) uuid.UUID {
		return seedItem(t, db, seedWork(t, db, kind), mediaType, title)
	}

	done := item("anime", "anime_season", "Completed Show")
	seedMediaProgress(t, db, done, "completed", "episode", f(12), f(12), false, older)
	active := item("anime", "movie", "Active Movie")
	seedMediaProgress(t, db, active, "in_progress", "episode", f(1), nil, false, recent)
	paused := item("anime", "anime_season", "Paused Secret")
	seedMediaProgress(t, db, paused, "in_progress", "episode", f(3), f(12), true, recent)
	planned := item("anime", "ova", "Planned Secret")
	seedMediaProgress(t, db, planned, "planned", "", nil, nil, false, recent)
	dropped := item("anime", "ona", "Dropped Secret")
	seedMediaProgress(t, db, dropped, "abandoned", "", nil, nil, false, recent)
	game := item("game", "game", "Completed Game")
	seedMediaProgress(t, db, game, "completed", "", f(40), nil, false, older)
	playing := item("game", "game", "Playing Game")
	seedMediaProgress(t, db, playing, "in_progress", "", nil, nil, false, recent)
	pausedGame := item("game", "game", "Paused Game Secret")
	seedMediaProgress(t, db, pausedGame, "in_progress", "", nil, nil, true, recent)
	manga := item("manga", "manga", "Completed Manga")
	seedMediaProgress(t, db, manga, "completed", "volume", f(24), f(24), false, older)
	novel := item("manga", "light_novel", "Reading Novel")
	seedMediaProgress(t, db, novel, "in_progress", "volume", f(3), f(9), false, recent)
	pausedManga := item("manga", "manga", "Paused Manga Secret")
	seedMediaProgress(t, db, pausedManga, "in_progress", "volume", f(2), f(9), true, recent)
	book := item("book", "book", "A Book Secret")
	seedMediaProgress(t, db, book, "completed", "", nil, nil, false, recent)

	// Provider ids, matching metadata and ratings must never reach the payload.
	if err := db.Exec(`insert into tb_media_external_refs
		(id, scope_type, scope_id, provider, external_id, matched_by, confidence, created_at)
		values (?, 'item', ?, 'bangumi', '98765', 'source_identity', 0.42, ?)`,
		uuid.New(), done, time.Now().UTC()).Error; err != nil {
		t.Fatalf("seed external ref: %v", err)
	}
	if err := db.Exec(`insert into tb_media_consumption_events (id, media_item_id, event_type, event_at, source_kind, rating, rating_scale, created_at)
		values (?, ?, 'rated', ?, 'test', 9.5, 10, ?)`, uuid.New(), done, older, time.Now().UTC()).Error; err != nil {
		t.Fatalf("seed rating: %v", err)
	}
	bumpMediaRevision(t, db)

	rec, anime := publicMediaList(t, server, "anime")
	if got := rec.Header().Get("Cache-Control"); got != publicYearCacheControl {
		t.Fatalf("Cache-Control = %q", got)
	}
	if len(anime) != 2 {
		t.Fatalf("anime = %v, want exactly the in-progress and completed item", anime)
	}
	// These fixtures carry no calendar dates, so their order is not asserted:
	// the contract orders by completion date and falls back to the id.
	animeByTitle := map[string]map[string]any{}
	for _, row := range anime {
		animeByTitle[stringValueOrEmpty(row["title"])] = row
	}
	activeRow, doneRow := animeByTitle["Active Movie"], animeByTitle["Completed Show"]
	if activeRow == nil || doneRow == nil {
		t.Fatalf("anime = %v, want Active Movie and Completed Show", anime)
	}
	if activeRow["status"] != "in_progress" || activeRow["format"] != "movie" || activeRow["progress_units"] != float64(1) || activeRow["progress_total"] != nil {
		t.Fatalf("active anime = %v", activeRow)
	}
	if doneRow["progress_units"] != float64(12) || doneRow["progress_total"] != float64(12) {
		t.Fatalf("completed anime progress = %v", doneRow)
	}
	id, _ := activeRow["id"].(string)
	if !strings.HasPrefix(id, "media_") {
		t.Fatalf("id %q is not media_-prefixed", id)
	}
	allowed := map[string]bool{"id": true, "title": true, "original_title": true, "original_language": true, "format": true, "status": true, "progress_units": true, "progress_total": true, "started_at": true, "finished_at": true}
	for _, row := range anime {
		for key := range row {
			if !allowed[key] {
				t.Fatalf("anime row carries non-allowlisted field %q: %v", key, row)
			}
		}
	}

	gamesRec, games := publicMediaList(t, server, "games")
	if len(games) != 2 {
		t.Fatalf("games = %v, want the playing and completed game", games)
	}
	gameTitles := map[string]bool{}
	for _, row := range games {
		gameTitles[stringValueOrEmpty(row["title"])] = true
		if row["progress_units"] != nil || row["progress_total"] != nil {
			t.Fatalf("unit-less game progress must be null: %v", row)
		}
	}
	if !gameTitles["Playing Game"] || !gameTitles["Completed Game"] {
		t.Fatalf("games = %v, want Playing Game and Completed Game", games)
	}

	mangaRec, mangaRows := publicMediaList(t, server, "manga")
	if len(mangaRows) != 2 {
		t.Fatalf("manga = %v, want the in-progress light novel and the completed manga, no book", mangaRows)
	}
	mangaByTitle := map[string]map[string]any{}
	for _, row := range mangaRows {
		mangaByTitle[stringValueOrEmpty(row["title"])] = row
	}
	novelRow := mangaByTitle["Reading Novel"]
	if novelRow == nil || mangaByTitle["Completed Manga"] == nil {
		t.Fatalf("manga = %v, want Reading Novel and Completed Manga", mangaRows)
	}
	if novelRow["format"] != "light_novel" || novelRow["progress_units"] != float64(3) || novelRow["progress_total"] != float64(9) {
		t.Fatalf("light novel = %v", novelRow)
	}
	for _, row := range mangaRows {
		for key := range row {
			if !allowed[key] || key == "unit" {
				t.Fatalf("manga row carries non-allowlisted field %q: %v", key, row)
			}
		}
	}
	if _, booksRows := publicMediaList(t, server, "books"); len(booksRows) != 1 || booksRows[0]["title"] != "A Book Secret" {
		t.Fatalf("books = %v, want only the book", booksRows)
	}

	for _, body := range []string{rec.Body.String(), gamesRec.Body.String(), mangaRec.Body.String()} {
		for _, banned := range []string{"98765", "bangumi", "matched_by", "confidence", "score", "rating", "9.5", "Secret", "A Book", "volume"} {
			if strings.Contains(body, banned) {
				t.Fatalf("public media payload leaks %q: %s", banned, body)
			}
		}
	}

	etag := rec.Header().Get("ETag")
	if etag == "" {
		t.Fatal("anime part needs a validator")
	}
	more := item("anime", "special", "Newly Completed")
	seedMediaProgress(t, db, more, "completed", "", nil, nil, false, recent.Add(time.Hour))
	bumpMediaRevision(t, db)
	conditional := httptest.NewRequest(http.MethodGet, "/public/v1/anime?year=undated", nil)
	conditional.Header.Set("If-None-Match", etag)
	rebuilt := httptest.NewRecorder()
	server.ServeHTTP(rebuilt, conditional)
	if rebuilt.Code != http.StatusOK || rebuilt.Header().Get("ETag") == etag {
		t.Fatalf("media revision change did not rebuild anime: %d %v", rebuilt.Code, rebuilt.Header())
	}
	var after []map[string]any
	if err := json.Unmarshal(rebuilt.Body.Bytes(), &after); err != nil || len(after) != 3 {
		t.Fatalf("anime after revision bump = %v (%v)", after, err)
	}

	if err := db.Exec(`update tb_media_items set title = ' ' where id = ?`, more).Error; err != nil {
		t.Fatalf("seed invalid anime: %v", err)
	}
	bumpMediaRevision(t, db)
	if got := publicGet(t, server, "/public/v1/anime?year=undated"); got.Code != http.StatusInternalServerError {
		t.Fatalf("invalid anime response = %d, want 500", got.Code)
	}
	if got := publicGet(t, server, "/public/v1/summary?year=2026"); got.Code != http.StatusOK {
		t.Fatalf("invalid anime broke activity summary: %d", got.Code)
	}
}

// TestIntegrationPublicMediaProgressTotalUsesTheStoredEpisodeCount drives the
// counted total: an anime in progress with no provider total serves the item's
// episode count, while a manga counted in volumes never borrows the chapter
// count of another unit.
func TestIntegrationPublicMediaProgressTotalUsesTheStoredEpisodeCount(t *testing.T) {
	db := openIntegrationDB(t)
	resetIntegrationDB(t, db)
	resetMediaTables(t, db)
	t.Cleanup(func() { resetIntegrationDB(t, db) })
	server := newIntegrationServer(t, db)

	recent := time.Date(2026, 11, 12, 1, 22, 14, 0, time.UTC)
	f := func(v float64) *float64 { return &v }
	item := func(kind, mediaType, title string) uuid.UUID {
		return seedItem(t, db, seedWork(t, db, kind), mediaType, title)
	}

	show := item("anime", "anime_season", "Counting Show")
	if err := db.Exec(`update tb_media_items set episode_count = 12 where id = ?`, show).Error; err != nil {
		t.Fatalf("seed episode count: %v", err)
	}
	seedMediaProgress(t, db, show, "in_progress", "episodes", f(3), nil, false, recent)

	comic := item("manga", "manga", "Counting Manga")
	if err := db.Exec(`update tb_media_items set chapter_count = 120 where id = ?`, comic).Error; err != nil {
		t.Fatalf("seed chapter count: %v", err)
	}
	seedMediaProgress(t, db, comic, "in_progress", "volumes", f(5), nil, false, recent)
	bumpMediaRevision(t, db)

	_, animeRows := publicMediaList(t, server, "anime")
	if len(animeRows) != 1 {
		t.Fatalf("anime = %v, want the counting show", animeRows)
	}
	if animeRows[0]["progress_units"] != float64(3) || animeRows[0]["progress_total"] != float64(12) {
		t.Fatalf("anime progress = %v, want 3/12 from the item's episode count", animeRows[0])
	}

	_, mangaRows := publicMediaList(t, server, "manga")
	if len(mangaRows) != 1 {
		t.Fatalf("manga = %v, want the counting manga", mangaRows)
	}
	if mangaRows[0]["progress_units"] != float64(5) || mangaRows[0]["progress_total"] != nil {
		t.Fatalf("manga progress = %v, want 5 volumes and no invented total", mangaRows[0])
	}
}
