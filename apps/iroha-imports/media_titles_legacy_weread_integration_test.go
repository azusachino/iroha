//go:build integration

package imports

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
)

// TestBackfillMediaWorkTitlesDropsALegacyWereadOriginal reproduces the shipped
// defect: production stored the Chinese edition title of 459 books as
// title_kind='original', so the backfill projected an edition as the work's
// authored title. Migration 00031 relabels those claims, and a later original
// claim from the catalog then wins the projection.
func TestBackfillMediaWorkTitlesDropsALegacyWereadOriginal(t *testing.T) {
	db := openImportsIntegrationDB(t)
	now := time.Now().UTC()
	workID, itemID := uuid.New(), uuid.New()
	editionTitle := "挪威的森林"

	if err := db.Create(&models.MediaWork{
		ID: workID, WorkKind: mediaWorkKind, PrimaryTitle: editionTitle,
		OriginalTitle: editionTitle, OriginalLanguage: "zh", CreatedAt: now, UpdatedAt: now,
	}).Error; err != nil {
		t.Fatalf("seed media work: %v", err)
	}
	if err := db.Create(&models.MediaItem{
		ID: itemID, WorkID: &workID, MediaType: "book", ItemRole: "book",
		Title: editionTitle, CreatedAt: now, UpdatedAt: now,
	}).Error; err != nil {
		t.Fatalf("seed media item: %v", err)
	}
	t.Cleanup(func() {
		_ = db.Exec("delete from tb_media_titles where scope_id = ?", itemID).Error
		_ = db.Exec("delete from tb_media_items where id = ?", itemID).Error
		_ = db.Exec("delete from tb_media_works where id = ?", workID).Error
	})

	seedTitle := func(title models.MediaTitle) {
		t.Helper()
		title.ID, title.ScopeType, title.ScopeID, title.CreatedAt = uuid.New(), mediaScopeType, itemID, now
		if err := db.Create(&title).Error; err != nil {
			t.Fatalf("seed media title: %v", err)
		}
	}
	seedTitle(models.MediaTitle{
		Title: editionTitle, Language: "zh", TitleKind: "original", Provider: "weread", IsPrimary: true,
	})

	migration, err := os.ReadFile(filepath.Join("..", "iroha-server", "db", "migrations", "00031_relabel_weread_edition_titles.up.sql"))
	if err != nil {
		t.Fatalf("read migration 00031: %v", err)
	}
	if err := db.Exec(string(migration)).Error; err != nil {
		t.Fatalf("apply migration 00031: %v", err)
	}

	var relabeled models.MediaTitle
	if err := db.First(&relabeled, "scope_id = ? AND provider = ?", itemID, "weread").Error; err != nil {
		t.Fatalf("reload weread claim: %v", err)
	}
	if relabeled.TitleKind != "localized" {
		t.Fatalf("weread claim kind = %q, want localized", relabeled.TitleKind)
	}

	if _, err := BackfillMediaWorkTitles(db); err != nil {
		t.Fatalf("backfill media work titles: %v", err)
	}
	loadWork := func() models.MediaWork {
		t.Helper()
		var work models.MediaWork
		if err := db.First(&work, "id = ?", workID).Error; err != nil {
			t.Fatalf("reload media work: %v", err)
		}
		return work
	}
	work := loadWork()
	if work.OriginalTitle != "" || work.OriginalLanguage != "" {
		t.Fatalf("original = %q/%q, want empty: a Chinese edition title is not an original", work.OriginalTitle, work.OriginalLanguage)
	}

	seedTitle(models.MediaTitle{
		Title: "Norwegian Wood", TitleKind: "original", Provider: "hardcover",
	})
	if _, err := BackfillMediaWorkTitles(db); err != nil {
		t.Fatalf("second backfill: %v", err)
	}
	if work := loadWork(); work.OriginalTitle != "Norwegian Wood" {
		t.Fatalf("original title = %q, want the catalog's original title", work.OriginalTitle)
	}
}
