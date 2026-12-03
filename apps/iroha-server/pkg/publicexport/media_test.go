package publicexport

import (
	"encoding/json"
	"strings"
	"testing"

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
