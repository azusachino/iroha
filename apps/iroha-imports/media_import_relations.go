// Media creators and relation edges.
package imports

import (
	"errors"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// persistMediaCreators records the credited creator roles a source reports for
// an item. A creator row is canonical by name; each role is scoped to the item,
// so one edition's translator cannot become another edition's author. Replaying
// the same source snapshot reuses the existing rows instead of duplicating
// them, and a single observation that repeats a credit is collapsed here.
func persistMediaCreators(tx *gorm.DB, itemID uuid.UUID, media observations.Media) error {
	now := time.Now().UTC()
	seen := make(map[string]struct{}, len(media.Creators))
	for _, credit := range media.Creators {
		name := strings.TrimSpace(credit.Name)
		if name == "" {
			continue
		}
		role := strings.TrimSpace(credit.Role)
		if role == "" {
			role = observations.MediaCreatorRoleAuthor
		}
		key := name + "\x00" + role
		if _, duplicate := seen[key]; duplicate {
			continue
		}
		seen[key] = struct{}{}

		var creator models.MediaCreator
		result := tx.Where("name = ?", name).First(&creator)
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			creatorID, err := ids.New()
			if err != nil {
				return err
			}
			creator = models.MediaCreator{ID: creatorID, Name: name, SortName: name, CreatedAt: now, UpdatedAt: now}
			if err := tx.Create(&creator).Error; err != nil {
				return err
			}
		} else if result.Error != nil {
			return result.Error
		}

		var existing models.MediaCreatorRole
		result = tx.Where("creator_id = ? and scope_type = ? and scope_id = ? and role = ?", creator.ID, mediaScopeType, itemID, role).First(&existing)
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			roleID, err := ids.New()
			if err != nil {
				return err
			}
			if err := tx.Create(&models.MediaCreatorRole{
				ID: roleID, CreatorID: creator.ID, ScopeType: mediaScopeType, ScopeID: itemID,
				Role: role, Provider: credit.Provider, CreatedAt: now,
			}).Error; err != nil {
				return err
			}
		} else if result.Error != nil {
			return result.Error
		}
	}
	return nil
}

// persistMediaRelations writes the provider relation graph (adaptation/sequel/
// etc.) into tb_media_relations. Both endpoints must already resolve to items
// via external refs; edges to items not (yet) in the collection are skipped
// rather than materialized as stub items. The unique constraint dedupes edges
// re-observed across syncs.
func persistMediaRelations(tx *gorm.DB, itemID uuid.UUID, media observations.Media) error {
	for _, rel := range media.Relations {
		if rel.RelationType == "" || rel.ToExternalID == "" {
			continue
		}
		toRef, err := findExternalRef(tx, rel.Provider, rel.ToExternalID)
		if err != nil {
			return err
		}
		if toRef == nil {
			continue
		}
		fromID := itemID
		if rel.FromExternalID != "" && rel.FromExternalID != media.ExternalID {
			fromRef, err := findExternalRef(tx, rel.Provider, rel.FromExternalID)
			if err != nil {
				return err
			}
			if fromRef == nil {
				continue
			}
			fromID = fromRef.ScopeID
		}
		id, err := ids.New()
		if err != nil {
			return err
		}
		relation := models.MediaRelation{
			ID: id, FromType: mediaScopeType, FromID: fromID, ToType: mediaScopeType, ToID: toRef.ScopeID,
			RelationType: rel.RelationType, Provider: rel.Provider, Confidence: rel.Confidence, CreatedAt: time.Now().UTC(),
		}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&relation).Error; err != nil {
			return err
		}
	}
	return nil
}
