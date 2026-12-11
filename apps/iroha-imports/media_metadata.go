// Persisting a media observation's titles and metadata rows.
package imports

import (
	"errors"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func persistMediaMetadata(tx *gorm.DB, itemID uuid.UUID, media observations.Media) error {
	now := time.Now().UTC()
	for _, title := range media.Titles {
		if strings.TrimSpace(title.Title) == "" {
			continue
		}
		var existing models.MediaTitle
		result := tx.Where("scope_type = ? and scope_id = ? and title = ? and provider = ?", mediaScopeType, itemID, title.Title, title.Provider).First(&existing)
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			id, err := ids.New()
			if err != nil {
				return err
			}
			if err := tx.Create(&models.MediaTitle{ID: id, ScopeType: mediaScopeType, ScopeID: itemID, Title: title.Title, Language: title.Language, Script: title.Script, Region: title.Region, TitleKind: i18n.NormalizeTitleKind(title.Provider, title.TitleKind), Provider: title.Provider, IsPrimary: title.IsPrimary, Confidence: title.Confidence, CreatedAt: now}).Error; err != nil {
				return err
			}
		} else if result.Error != nil {
			return result.Error
		}
	}
	for _, ref := range media.ExternalRefs {
		if ref.Provider == "" || ref.ExternalID == "" {
			continue
		}
		id, err := ids.New()
		if err != nil {
			return err
		}
		// INSERT ... ON CONFLICT DO NOTHING, not lookup-then-insert: concurrent
		// workers can resolve the same (provider, external_id) at once, and a
		// plain check-then-create races the unique constraint.
		newRef := models.MediaExternalRef{ID: id, ScopeType: mediaScopeType, ScopeID: itemID, Provider: ref.Provider, ExternalID: ref.ExternalID, ExternalURL: ref.ExternalURL, MatchedBy: ref.MatchedBy, Confidence: ref.Confidence, CreatedAt: now}
		result := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "provider"}, {Name: "external_id"}},
			DoNothing: true,
		}).Create(&newRef)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			var existing models.MediaExternalRef
			if err := tx.Where("provider = ? and external_id = ?", ref.Provider, ref.ExternalID).First(&existing).Error; err != nil {
				return err
			}
			if existing.ScopeID != itemID {
				// A secondary provider ref can already belong to another item.
				// Keep the incoming source evidence and skip only this ref so
				// the rest of the provider snapshot still imports.
				continue
			}
		}
	}
	return nil
}
