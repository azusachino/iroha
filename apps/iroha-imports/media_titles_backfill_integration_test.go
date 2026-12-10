//go:build integration

package imports

import (
	"testing"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
)

// TestBackfillMediaWorkTitlesReprojectsFromClaims reproduces the production
// state where a work's original title was seeded from its display title, and
// proves the backfill replaces it with the stored native claim and then leaves
// it alone on a second run.
func TestBackfillMediaWorkTitlesReprojectsFromClaims(t *testing.T) {
	db := openImportsIntegrationDB(t)
	now := time.Now().UTC()
	workID, itemID := uuid.New(), uuid.New()
	displayTitle := "药屋少女的呢喃 第二季"

	if err := db.Create(&models.MediaWork{
		ID: workID, WorkKind: mediaWorkKind, PrimaryTitle: displayTitle,
		OriginalTitle: displayTitle, OriginalLanguage: "zh", CreatedAt: now, UpdatedAt: now,
	}).Error; err != nil {
		t.Fatalf("seed media work: %v", err)
	}
	if err := db.Create(&models.MediaItem{
		ID: itemID, WorkID: &workID, MediaType: "anime", ItemRole: "main",
		Title: displayTitle, CreatedAt: now, UpdatedAt: now,
	}).Error; err != nil {
		t.Fatalf("seed media item: %v", err)
	}
	t.Cleanup(func() {
		_ = db.Exec("delete from tb_media_titles where scope_id = ?", itemID).Error
		_ = db.Exec("delete from tb_media_items where id = ?", itemID).Error
		_ = db.Exec("delete from tb_media_works where id = ?", workID).Error
	})

	for _, title := range []models.MediaTitle{
		{Title: displayTitle, Language: "zh-Hans", TitleKind: "localized", Provider: "bangumi", IsPrimary: true},
		{Title: "薬屋のひとりごと 第2期", Language: "ja", TitleKind: "original", Provider: "anilist"},
	} {
		title.ID, title.ScopeType, title.ScopeID, title.CreatedAt = uuid.New(), mediaScopeType, itemID, now
		if err := db.Create(&title).Error; err != nil {
			t.Fatalf("seed media title: %v", err)
		}
	}

	if _, err := BackfillMediaWorkTitles(db); err != nil {
		t.Fatalf("backfill media work titles: %v", err)
	}

	var work models.MediaWork
	if err := db.First(&work, "id = ?", workID).Error; err != nil {
		t.Fatalf("reload media work: %v", err)
	}
	if work.OriginalTitle != "薬屋のひとりごと 第2期" {
		t.Fatalf("original title = %q, want the anilist native title", work.OriginalTitle)
	}
	if work.OriginalLanguage != "ja" {
		t.Fatalf("original language = %q, want ja", work.OriginalLanguage)
	}

	secondRun, err := BackfillMediaWorkTitles(db)
	if err != nil {
		t.Fatalf("second backfill: %v", err)
	}
	if secondRun != 0 {
		t.Fatalf("second backfill changed %d works, want 0", secondRun)
	}
}

// TestBackfillMediaWorkTitlesLeavesAWorkWithoutAnOriginalClaimEmpty covers the
// WeRead edition title: a stored localized claim is not an original, so the
// work's original title and language are cleared rather than faked.
func TestBackfillMediaWorkTitlesLeavesAWorkWithoutAnOriginalClaimEmpty(t *testing.T) {
	db := openImportsIntegrationDB(t)
	now := time.Now().UTC()
	workID, itemID := uuid.New(), uuid.New()

	if err := db.Create(&models.MediaWork{
		ID: workID, WorkKind: mediaWorkKind, PrimaryTitle: "挪威的森林",
		OriginalTitle: "挪威的森林", OriginalLanguage: "zh", CreatedAt: now, UpdatedAt: now,
	}).Error; err != nil {
		t.Fatalf("seed media work: %v", err)
	}
	if err := db.Create(&models.MediaItem{
		ID: itemID, WorkID: &workID, MediaType: "book", ItemRole: "main",
		Title: "挪威的森林", CreatedAt: now, UpdatedAt: now,
	}).Error; err != nil {
		t.Fatalf("seed media item: %v", err)
	}
	t.Cleanup(func() {
		_ = db.Exec("delete from tb_media_titles where scope_id = ?", itemID).Error
		_ = db.Exec("delete from tb_media_items where id = ?", itemID).Error
		_ = db.Exec("delete from tb_media_works where id = ?", workID).Error
	})

	title := models.MediaTitle{
		ID: uuid.New(), ScopeType: mediaScopeType, ScopeID: itemID, Title: "挪威的森林",
		Language: "zh", TitleKind: "localized", Provider: "weread", IsPrimary: true, CreatedAt: now,
	}
	if err := db.Create(&title).Error; err != nil {
		t.Fatalf("seed media title: %v", err)
	}

	if _, err := BackfillMediaWorkTitles(db); err != nil {
		t.Fatalf("backfill media work titles: %v", err)
	}

	var work models.MediaWork
	if err := db.First(&work, "id = ?", workID).Error; err != nil {
		t.Fatalf("reload media work: %v", err)
	}
	if work.OriginalTitle != "" || work.OriginalLanguage != "" {
		t.Fatalf("original = %q/%q, want empty for a work with only a localized claim", work.OriginalTitle, work.OriginalLanguage)
	}
}
