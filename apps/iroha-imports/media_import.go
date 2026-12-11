package imports

import (
	"errors"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"gorm.io/gorm"
)

func (s *Service) persistMediaTx(tx *gorm.DB, rawFile models.RawFile, parsed []observations.Media, snapshot models.ImportSnapshot) error {
	if err := tx.Create(&snapshot).Error; err != nil {
		return err
	}
	for _, media := range parsed {
		if err := persistMediaObservation(tx, rawFile, snapshot, media, s.mediaBridge); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) persistMediaHistoryTx(tx *gorm.DB, rawFile models.RawFile, parsed []observations.MediaHistory, snapshot models.ImportSnapshot) error {
	if err := tx.Create(&snapshot).Error; err != nil {
		return err
	}
	for _, history := range parsed {
		itemID, err := ensureMediaItem(tx, history.Media, s.mediaBridge)
		if err != nil {
			return err
		}
		if err := persistMediaMetadata(tx, itemID, history.Media); err != nil {
			return err
		}
		if err := persistMediaCreators(tx, itemID, history.Media); err != nil {
			return err
		}
		if err := persistMediaRelations(tx, itemID, history.Media); err != nil {
			return err
		}
		for _, update := range history.Updates {
			if err := persistMediaStateUpdate(tx, rawFile, snapshot, itemID, update); err != nil {
				return err
			}
		}
		if err := persistMediaEvents(tx, rawFile, itemID, history.Media); err != nil {
			return err
		}
	}
	return nil
}

func persistMediaObservation(tx *gorm.DB, rawFile models.RawFile, snapshot models.ImportSnapshot, media observations.Media, bridge MediaRefBridge) error {
	itemID, err := ensureMediaItem(tx, media, bridge)
	if err != nil {
		return err
	}

	if err := persistMediaMetadata(tx, itemID, media); err != nil {
		return err
	}
	if err := persistMediaCreators(tx, itemID, media); err != nil {
		return err
	}
	listName := media.Provider + " library"
	var list models.MediaList
	result := tx.Where("source_kind = ? and name = ?", media.Provider, listName).First(&list)
	if errors.Is(result.Error, gorm.ErrRecordNotFound) {
		listID, err := ids.New()
		if err != nil {
			return err
		}
		now := time.Now().UTC()
		list = models.MediaList{
			ID:         listID,
			Name:       listName,
			ListKind:   mediaListKind,
			SourceKind: media.Provider,
			CreatedAt:  now,
			UpdatedAt:  now,
		}
		if err := tx.Create(&list).Error; err != nil {
			return err
		}
	} else if result.Error != nil {
		return result.Error
	}
	var listItem models.MediaListItem
	result = tx.Where("list_id = ? and media_item_id = ?", list.ID, itemID).First(&listItem)
	if errors.Is(result.Error, gorm.ErrRecordNotFound) {
		listItemID, err := ids.New()
		if err != nil {
			return err
		}
		if err := tx.Create(&models.MediaListItem{ID: listItemID, ListID: list.ID, MediaItemID: itemID, CreatedAt: time.Now().UTC()}).Error; err != nil {
			return err
		}
	} else if result.Error != nil {
		return result.Error
	}

	if err := persistMediaRelations(tx, itemID, media); err != nil {
		return err
	}
	if err := persistMediaEvents(tx, rawFile, itemID, media); err != nil {
		return err
	}
	if err := persistMediaStateHistory(tx, rawFile, snapshot, itemID, media); err != nil {
		return err
	}
	return upsertMediaProgress(tx, rawFile, itemID, media)
}
