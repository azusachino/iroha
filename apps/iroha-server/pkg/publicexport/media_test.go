package publicexport

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
	"github.com/google/uuid"
)

func f64(v float64) *float64 { return &v }

func TestToMediaEntryAllowlistAndNullableProgress(t *testing.T) {
	counted := ToMediaEntry(media.MediaExport{ID: uuid.New(), Title: "Frieren", MediaType: "anime_season", Status: "in_progress", Unit: "episode", Position: f64(5), Total: f64(28)})
	game := ToMediaEntry(media.MediaExport{ID: uuid.New(), Title: "Hades", MediaType: "game", Status: "completed", Position: f64(12)})
	for _, entry := range []MediaEntry{counted, game} {
		if err := validateMediaEntry(entry); err != nil {
			t.Fatalf("valid entry rejected: %v", err)
		}
	}
	if counted.ProgressUnits == nil || *counted.ProgressUnits != 5 || *counted.ProgressTotal != 28 {
		t.Fatalf("counted progress = %v/%v", counted.ProgressUnits, counted.ProgressTotal)
	}
	if game.ProgressUnits != nil || game.ProgressTotal != nil {
		t.Fatalf("unit-less progress must be null, got %v/%v", game.ProgressUnits, game.ProgressTotal)
	}
	body, err := json.Marshal(game)
	if err != nil {
		t.Fatal(err)
	}
	var keys map[string]any
	_ = json.Unmarshal(body, &keys)
	for _, want := range []string{"id", "title", "format", "status", "progress_units", "progress_total"} {
		if _, ok := keys[want]; !ok {
			t.Fatalf("payload missing %q: %s", want, body)
		}
	}
	if len(keys) != 6 || keys["progress_units"] != nil {
		t.Fatalf("unexpected payload: %s", body)
	}
	if strings.Contains(string(body), "score") {
		t.Fatalf("score leaked: %s", body)
	}
}

func TestValidateMediaEntryRejects(t *testing.T) {
	good := MediaEntry{ID: "media_abc", Title: "x", Format: "game", Status: "completed"}
	if err := ValidateAnime([]MediaEntry{good}); err != nil {
		t.Fatal(err)
	}
	bad := map[string]MediaEntry{
		"raw uuid": {ID: uuid.NewString(), Title: "x", Status: "completed"},
		"blank":    {ID: "media_a", Title: " ", Status: "completed"},
		// Not a stored status: a paused item is in_progress with hidden_from_continue,
		// and ExportFamily drops it before the validator sees it.
		"paused":   {ID: "media_a", Title: "x", Status: "paused"},
		"planned":  {ID: "media_a", Title: "x", Status: "planned"},
		"too long": {ID: "media_a", Title: strings.Repeat("x", 513), Status: "completed"},
		"negative": {ID: "media_a", Title: "x", Status: "completed", ProgressUnits: f64(-1)},
	}
	for name, entry := range bad {
		if ValidateGames([]MediaEntry{entry}) == nil {
			t.Errorf("%s accepted", name)
		}
	}
}

// TestToMediaEntryPublishesTheDateBasis proves a published row states the date
// it is filed under and what that date is. A month-precision completion is
// published with its representative day and its precision, never promoted into
// finished_at, so a consumer can render "May 2024" instead of an invented day.
func TestToMediaEntryPublishesTheDateBasis(t *testing.T) {
	may := time.Date(2024, time.May, 1, 0, 0, 0, 0, time.UTC)
	row := media.MediaExport{
		ID: uuid.New(), Title: "Frieren", MediaType: "anime_season", Status: "completed",
		FiledOn: &may, DateBasis: media.DateBasisCompleted, DatePrecision: media.DatePrecisionMonth,
	}
	entry := ToMediaEntry(row)
	if entry.Date != "2024-05-01" || entry.DateBasis != media.DateBasisCompleted || entry.DatePrecision != media.DatePrecisionMonth {
		t.Fatalf("filed date = %q %q %q, want 2024-05-01 completed month", entry.Date, entry.DateBasis, entry.DatePrecision)
	}
	if entry.FinishedAt != nil {
		t.Fatalf("a coarse date must not fill finished_at: %v", entry.FinishedAt)
	}
	if err := ValidateAnime([]MediaEntry{entry}); err != nil {
		t.Fatalf("valid coarse entry rejected: %v", err)
	}

	logged := time.Date(2024, time.March, 2, 0, 0, 0, 0, time.UTC)
	entry = ToMediaEntry(media.MediaExport{
		ID: uuid.New(), Title: "Hades", MediaType: "game", Status: "completed",
		FiledOn: &logged, DateBasis: media.DateBasisListUpdated, DatePrecision: media.DatePrecisionDay,
	})
	if entry.Date != "2024-03-02" || entry.DateBasis != media.DateBasisListUpdated {
		t.Fatalf("logged date = %q %q, want 2024-03-02 list_updated", entry.Date, entry.DateBasis)
	}
	if err := ValidateGames([]MediaEntry{entry}); err != nil {
		t.Fatalf("valid logged entry rejected: %v", err)
	}

	undated := ToMediaEntry(media.MediaExport{ID: uuid.New(), Title: "Undated", MediaType: "game", Status: "completed"})
	if undated.Date != "" || undated.DateBasis != "" || undated.DatePrecision != "" {
		t.Fatalf("undated entry states a date: %+v", undated)
	}
}

// TestValidateMediaEntryDateContract proves the validator refuses the states the
// date contract forbids: a basis without a date, an unpublished basis or
// precision, a coarse date that is not on the representative first day, and a
// logged date claiming to be coarser than the instant it came from.
func TestValidateMediaEntryDateContract(t *testing.T) {
	good := MediaEntry{ID: "media_abc", Title: "x", Format: "anime_season", Status: "completed"}
	cases := map[string]MediaEntry{
		"basis without date":    {DateBasis: media.DateBasisCompleted, DatePrecision: media.DatePrecisionDay},
		"unpublished basis":     {Date: "2024-05-01", DateBasis: "guessed", DatePrecision: media.DatePrecisionDay},
		"unpublished precision": {Date: "2024-05-01", DateBasis: media.DateBasisCompleted, DatePrecision: "week"},
		"not a calendar date":   {Date: "2024-05", DateBasis: media.DateBasisCompleted, DatePrecision: media.DatePrecisionDay},
		"month on a chosen day": {Date: "2024-05-17", DateBasis: media.DateBasisCompleted, DatePrecision: media.DatePrecisionMonth},
		"year on a chosen day":  {Date: "2024-03-01", DateBasis: media.DateBasisStarted, DatePrecision: media.DatePrecisionYear},
		"logged as a month":     {Date: "2024-05-01", DateBasis: media.DateBasisListUpdated, DatePrecision: media.DatePrecisionMonth},
	}
	for name, fields := range cases {
		entry := good
		entry.Date, entry.DateBasis, entry.DatePrecision = fields.Date, fields.DateBasis, fields.DatePrecision
		if err := ValidateAnime([]MediaEntry{entry}); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
}
