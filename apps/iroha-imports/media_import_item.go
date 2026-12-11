// Media item identity resolution and creation.
package imports

import (
	"errors"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func ensureMediaItem(tx *gorm.DB, media observations.Media, bridge MediaRefBridge) (uuid.UUID, error) {
	if media.Provider == "" {
		return uuid.Nil, errors.New("parsed media missing provider")
	}
	if media.ExternalID == "" {
		return uuid.Nil, errors.New("parsed media missing external id")
	}
	if media.Title == "" {
		return uuid.Nil, errors.New("parsed media missing title")
	}

	resolution, err := resolveMediaItem(tx, media, bridge)
	if err != nil {
		return uuid.Nil, err
	}
	var externalRef models.MediaExternalRef
	if resolution.ItemID == uuid.Nil {
		now := time.Now().UTC()
		var workID uuid.UUID
		var isNewWork bool

		// Work-level linking seam: when incoming item carries a verified work
		// external identity (e.g. from Hardcover target bridge), link it to the
		// existing canonical work rather than creating an orphaned 1:1 work.
		if media.WorkExternalID != "" {
			workRef, err := findExternalRef(tx, "hardcover_work", media.WorkExternalID)
			if err != nil {
				return uuid.Nil, err
			}
			if workRef != nil {
				var existingWork models.MediaWork
				if err := tx.First(&existingWork, "id = ?", workRef.ScopeID).Error; err == nil {
					workID = workRef.ScopeID
				} else {
					_ = tx.Delete(&models.MediaExternalRef{}, workRef.ID)
				}
			}
		}

		if workID == uuid.Nil {
			var err error
			workID, err = ids.New()
			if err != nil {
				return uuid.Nil, err
			}
			isNewWork = true
			// Native First: the authored title claim wins at creation. The work's
			// original title is a projection over title claims only, so a display
			// title never fills it.
			// media.Language is the provider's declaration about the work itself; a
			// provider that only knows the consumed edition's language must leave it
			// empty, because the projection never guesses a language from script.
			titleResolution := i18n.ResolveWorkTitles("", "", media.Language, titleCandidates(media.Titles))
			primaryTitle := titleResolution.PrimaryTitle
			if primaryTitle == "" {
				if media.WorkTitle != "" {
					primaryTitle = media.WorkTitle
				} else {
					primaryTitle = media.Title
				}
			}
			work := models.MediaWork{
				ID:               workID,
				WorkKind:         mediaWorkKind,
				PrimaryTitle:     primaryTitle,
				OriginalTitle:    titleResolution.OriginalTitle,
				OriginalLanguage: titleResolution.OriginalLanguage,
				Description:      media.Description,
				CreatedAt:        now,
				UpdatedAt:        now,
			}
			if err := tx.Create(&work).Error; err != nil {
				return uuid.Nil, err
			}
			if media.WorkExternalID != "" {
				workRefID, err := ids.New()
				if err != nil {
					return uuid.Nil, err
				}
				workRef := models.MediaExternalRef{
					ID:         workRefID,
					ScopeType:  "work",
					ScopeID:    workID,
					Provider:   "hardcover_work",
					ExternalID: media.WorkExternalID,
					MatchedBy:  "provider_id",
					CreatedAt:  now,
				}
				if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&workRef).Error; err != nil {
					return uuid.Nil, err
				}
			}
		}

		itemID, err := ids.New()
		if err != nil {
			return uuid.Nil, err
		}
		releaseDate, releasePrecision := canonicalReleaseDate(media)
		item := models.MediaItem{
			ID:                   itemID,
			WorkID:               &workID,
			MediaType:            media.MediaType,
			ItemRole:             itemRoleOrDefault(media.ItemRole),
			Title:                media.Title,
			ReleaseDate:          releaseDate,
			ReleaseDatePrecision: releasePrecision,
			SeasonNumber:         media.SeasonNumber,
			EpisodeNumber:        media.EpisodeNumber,
			ChapterNumber:        media.ChapterNumber,
			VolumeNumber:         media.VolumeNumber,
			DurationSeconds:      media.DurationSeconds,
			PageCount:            media.PageCount,
			EpisodeCount:         media.EpisodeCount,
			ChapterCount:         media.ChapterCount,
			Language:             media.Language,
			Country:              media.Country,
			Publisher:            media.Publisher,
			CoverImageURL:        media.CoverImageURL,
			CreatedAt:            now,
			UpdatedAt:            now,
		}
		if item.MediaType == "" {
			item.MediaType = mediaUnknownValue
		}
		if err := tx.Create(&item).Error; err != nil {
			return uuid.Nil, err
		}
		externalRefID, err := ids.New()
		if err != nil {
			return uuid.Nil, err
		}
		externalRef = models.MediaExternalRef{
			ID:         externalRefID,
			ScopeType:  mediaScopeType,
			ScopeID:    itemID,
			Provider:   media.Provider,
			ExternalID: media.ExternalID,
			MatchedBy:  "provider_id",
			CreatedAt:  now,
		}
		result := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "provider"}, {Name: "external_id"}},
			DoNothing: true,
		}).Create(&externalRef)
		if result.Error != nil {
			return uuid.Nil, result.Error
		}
		if result.RowsAffected == 0 {
			var existing models.MediaExternalRef
			if err := tx.Where("provider = ? and external_id = ?", media.Provider, media.ExternalID).First(&existing).Error; err != nil {
				return uuid.Nil, err
			}
			if err := tx.Delete(&models.MediaItem{}, itemID).Error; err != nil {
				return uuid.Nil, err
			}
			if isNewWork {
				_ = tx.Where("id = ? and not exists (select 1 from tb_media_items where work_id = ?)", workID, workID).Delete(&models.MediaWork{})
			}
			resolution.ItemID = existing.ScopeID
		} else if !isNewWork && workID != uuid.Nil {
			var siblings []models.MediaItem
			if err := tx.Where("work_id = ? and id != ?", workID, itemID).Find(&siblings).Error; err == nil {
				for _, sib := range siblings {
					relID, _ := ids.New()
					rel := models.MediaRelation{
						ID:           relID,
						FromType:     mediaScopeType,
						FromID:       itemID,
						ToType:       mediaScopeType,
						ToID:         sib.ID,
						RelationType: "edition",
						Provider:     media.Provider,
						CreatedAt:    now,
					}
					_ = tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&rel)
				}
			}
		}
		if resolution.ItemID == uuid.Nil {
			resolution.ItemID = itemID
		}
	} else {
		if err := requireMediaResolution(resolution); err != nil {
			return uuid.Nil, err
		}
		itemID := resolution.ItemID
		// The item is "owned" by this provider when its own primary ref already
		// pointed here before this sync: then a fresh parse (e.g. a reprocess
		// after a parser fix) may overwrite the item's core fields. If the item
		// was reached via a bridge/title match from a different provider, only
		// fill empty fields so we don't clobber the owner's values each sync.
		ownedItem := !resolution.Explicit || resolution.OwnsItem
		lookupErr := tx.Where("scope_type = ? and scope_id = ? and provider = ? and external_id = ?", mediaScopeType, itemID, media.Provider, media.ExternalID).First(&externalRef).Error
		if errors.Is(lookupErr, gorm.ErrRecordNotFound) {
			ownedItem = false
			if resolution.Explicit {
				// An explicit decision is stronger than the ref's current scope.
				// Rebind it here so an older replay or a concurrent bridge refresh
				// cannot undo the recorded choice.
				if err := tx.Model(&models.MediaExternalRef{}).
					Where("provider = ? and external_id = ?", media.Provider, media.ExternalID).
					Updates(map[string]any{"scope_id": itemID, "matched_by": mediaMatchDecision, "confidence": nil}).Error; err != nil {
					return uuid.Nil, err
				}
				if err := tx.Where("provider = ? and external_id = ?", media.Provider, media.ExternalID).First(&externalRef).Error; err != nil {
					return uuid.Nil, err
				}
			} else {
				refID, idErr := ids.New()
				if idErr != nil {
					return uuid.Nil, idErr
				}
				// INSERT ... ON CONFLICT DO NOTHING: (provider, external_id) is
				// unique across all items, so a concurrent job may have already
				// claimed this ref for a different item while we were resolving.
				newRef := models.MediaExternalRef{ID: refID, ScopeType: mediaScopeType, ScopeID: itemID, Provider: media.Provider, ExternalID: media.ExternalID, MatchedBy: resolution.MatchedBy, Confidence: resolution.Confidence, CreatedAt: time.Now().UTC()}
				result := tx.Clauses(clause.OnConflict{
					Columns:   []clause.Column{{Name: "provider"}, {Name: "external_id"}},
					DoNothing: true,
				}).Create(&newRef)
				if result.Error != nil {
					return uuid.Nil, result.Error
				}
				if result.RowsAffected == 0 {
					var existing models.MediaExternalRef
					if err := tx.Where("provider = ? and external_id = ?", media.Provider, media.ExternalID).First(&existing).Error; err != nil {
						return uuid.Nil, err
					}
					if existing.ScopeID != itemID {
						// The provider ref is already owned elsewhere. Preserve the
						// incoming raw observation, but do not block the import or
						// create a blocking action for a secondary-ref disagreement.
						externalRef = existing
						resolution.ItemID = existing.ScopeID
					} else {
						externalRef = existing
					}
				} else {
					externalRef = newRef
				}
			}
		} else if lookupErr != nil {
			return uuid.Nil, lookupErr
		}
		if err := refreshMediaItemFields(tx, itemID, media, ownedItem); err != nil {
			return uuid.Nil, err
		}
	}
	return resolution.ItemID, nil
}
