// Refreshing core item columns from a fresh observation.
package imports

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// refreshMediaItemFields updates the core columns of an already-existing item
// from a fresh observation. When owned (the item's own provider is syncing) a
// non-empty incoming value overwrites, so a reprocess after a parser fix
// re-applies; otherwise only empty columns are filled, so a bridge/title match
// from another provider never clobbers the owner's data.
func refreshMediaItemFields(tx *gorm.DB, itemID uuid.UUID, media observations.Media, owned bool) error {
	var item models.MediaItem
	if err := tx.First(&item, "id = ?", itemID).Error; err != nil {
		return err
	}
	updates := map[string]any{}
	setStr := func(col, existing, incoming string) {
		if incoming == "" || incoming == existing {
			return
		}
		if owned || existing == "" {
			updates[col] = incoming
		}
	}
	setInt := func(col string, existing, incoming *int) {
		if incoming == nil {
			return
		}
		if owned || existing == nil {
			updates[col] = *incoming
		}
	}
	setFloat := func(col string, existing, incoming *float64) {
		if incoming == nil {
			return
		}
		if owned || existing == nil {
			updates[col] = *incoming
		}
	}

	// Edition preserved: an item is one consumed edition (a Chinese WeRead book,
	// an English Hardcover edition), so its title follows the same ownership rule
	// as every other column. Script ranking used to let any Japanese or English
	// sync replace a Chinese edition's title. The edition title is the only item
	// title: the work projection owns the authored title.
	if media.Title != "" && media.Title != item.Title && (owned || item.Title == "") {
		updates["title"] = media.Title
	}

	if media.MediaType != "" && media.MediaType != mediaUnknownValue {
		setStr("media_type", item.MediaType, media.MediaType)
	}
	if media.ItemRole != "" {
		setStr("item_role", item.ItemRole, media.ItemRole)
	}
	if releaseDate, precision := canonicalReleaseDate(media); releaseDate != nil && (owned || item.ReleaseDate == nil) {
		updates["release_date"] = releaseDate
		updates["release_date_precision"] = precision
	}
	setInt("season_number", item.SeasonNumber, media.SeasonNumber)
	setInt("episode_number", item.EpisodeNumber, media.EpisodeNumber)
	setFloat("chapter_number", item.ChapterNumber, media.ChapterNumber)
	setFloat("volume_number", item.VolumeNumber, media.VolumeNumber)
	setInt("duration_seconds", item.DurationSeconds, media.DurationSeconds)
	setInt("page_count", item.PageCount, media.PageCount)
	setInt("episode_count", item.EpisodeCount, media.EpisodeCount)
	setInt("chapter_count", item.ChapterCount, media.ChapterCount)
	setStr("language", item.Language, media.Language)
	setStr("country", item.Country, media.Country)
	setStr("publisher", item.Publisher, media.Publisher)
	setStr("cover_image_url", item.CoverImageURL, media.CoverImageURL)

	if len(updates) > 0 {
		updates["updated_at"] = time.Now().UTC()
		if err := tx.Model(&models.MediaItem{}).Where("id = ?", itemID).Updates(updates).Error; err != nil {
			return err
		}
	}

	// Work titles are a pure projection over title claims (ADR-0012): Native
	// First, and a localized translation never overwrites the authored title.
	// Description follows the same owned/existing-empty rule as the item fields.
	if item.WorkID != nil && (media.Description != "" || len(media.Titles) > 0 || media.Title != "") {
		var work models.MediaWork
		if err := tx.First(&work, "id = ?", *item.WorkID).Error; err != nil {
			return err
		}
		workUpdates := map[string]any{}
		if media.Description != "" && (owned || work.Description == "") && work.Description != media.Description {
			workUpdates["description"] = media.Description
		}
		candidates := titleCandidates(media.Titles)
		if len(candidates) == 0 && media.Title != "" {
			// The provider gave no title claims; its display title is still a
			// localized claim about the work, never an authored one.
			candidates = []i18n.TitleCandidate{{
				Title:     media.Title,
				Language:  media.Language,
				TitleKind: i18n.TitleKindLocalized,
				Provider:  media.Provider,
			}}
		}
		resolution := i18n.ResolveWorkTitles(work.PrimaryTitle, work.OriginalTitle, work.OriginalLanguage, candidates)
		if resolution.PrimaryTitle != "" && resolution.PrimaryTitle != work.PrimaryTitle {
			workUpdates["primary_title"] = resolution.PrimaryTitle
		}
		if resolution.OriginalTitle != "" && resolution.OriginalTitle != work.OriginalTitle {
			workUpdates["original_title"] = resolution.OriginalTitle
		}
		if resolution.OriginalLanguage != "" && resolution.OriginalLanguage != work.OriginalLanguage {
			workUpdates["original_language"] = resolution.OriginalLanguage
		}
		if len(workUpdates) > 0 {
			workUpdates["updated_at"] = time.Now().UTC()
			if err := tx.Model(&models.MediaWork{}).Where("id = ?", *item.WorkID).Updates(workUpdates).Error; err != nil {
				return err
			}
		}
	}
	return nil
}
