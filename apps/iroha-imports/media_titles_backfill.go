package imports

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// BackfillMediaWorkTitles rebuilds every work's original title and language
// from that work's stored title claims, starting from empty. It replays no
// provider: claims are already the durable evidence, and the projection in
// i18n is the only place that decides precedence. A work with no original
// claim ends up with an empty original title.
//
// It is idempotent: a second run rewrites nothing and returns 0. The return
// value is the number of works actually changed.
func BackfillMediaWorkTitles(db *gorm.DB) (int, error) {
	var workIDs []uuid.UUID
	if err := db.Model(&models.MediaWork{}).Order("id").Pluck("id", &workIDs).Error; err != nil {
		return 0, err
	}

	updated := 0
	for _, workID := range workIDs {
		var titles []models.MediaTitle
		itemIDs := db.Model(&models.MediaItem{}).Select("id").Where("work_id = ?", workID)
		if err := db.Where("scope_type = ? AND scope_id IN (?)", mediaScopeType, itemIDs).Find(&titles).Error; err != nil {
			return updated, err
		}

		candidates := make([]i18n.TitleCandidate, 0, len(titles))
		for _, title := range titles {
			candidates = append(candidates, i18n.TitleCandidate{
				Title:      title.Title,
				Language:   title.Language,
				Script:     title.Script,
				Region:     title.Region,
				TitleKind:  title.TitleKind,
				Provider:   title.Provider,
				IsPrimary:  title.IsPrimary,
				Confidence: title.Confidence,
			})
		}
		originalTitle, originalLanguage := i18n.ProjectOriginalTitle(candidates)

		result := db.Model(&models.MediaWork{}).
			Where("id = ? AND (original_title IS DISTINCT FROM ? OR original_language IS DISTINCT FROM ?)", workID, originalTitle, originalLanguage).
			Updates(map[string]any{
				"original_title":    originalTitle,
				"original_language": originalLanguage,
				"updated_at":        time.Now().UTC(),
			})
		if result.Error != nil {
			return updated, result.Error
		}
		updated += int(result.RowsAffected)
	}
	return updated, nil
}
