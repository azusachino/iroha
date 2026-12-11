// Media consumption events as appended by an adapter.
package imports

import (
	"errors"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// persistMediaEvents appends only exact events explicitly supplied by an
// adapter. Provider list snapshots do not enter this table, and there is no
// fallback from a fuzzy completion date or import time.
func persistMediaEvents(tx *gorm.DB, rawFile models.RawFile, itemID uuid.UUID, media observations.Media) error {
	for _, event := range media.Events {
		if !observations.ValidMediaEventType(event.EventType) {
			return fmt.Errorf("media exact event has invalid event type %q", event.EventType)
		}
		if event.EventAt.IsZero() {
			return fmt.Errorf("media exact event %q is missing event_at", event.EventType)
		}
		event.EventAt = event.EventAt.UTC()
		existing, unchanged, err := findExistingEvent(tx, itemID, rawFile.SourceKind, event)
		if err != nil {
			return err
		}
		if unchanged {
			continue
		}
		if existing != nil {
			if err := tx.Model(existing).Updates(map[string]any{
				"event_at":         event.EventAt,
				"unit":             event.Unit,
				"position":         event.Position,
				"total":            event.Total,
				"progress_percent": event.ProgressPercent,
				"rating":           event.Rating,
				"rating_scale":     event.RatingScale,
				"note":             event.Note,
				"raw_file_id":      &rawFile.ID,
			}).Error; err != nil {
				return err
			}
			continue
		}
		id, err := ids.New()
		if err != nil {
			return err
		}
		if err := tx.Create(&models.MediaConsumptionEvent{
			ID:              id,
			MediaItemID:     itemID,
			EventType:       event.EventType,
			EventAt:         event.EventAt,
			SourceKind:      rawFile.SourceKind,
			SourceEventID:   event.SourceEventID,
			Unit:            event.Unit,
			Position:        event.Position,
			Total:           event.Total,
			ProgressPercent: event.ProgressPercent,
			Rating:          event.Rating,
			RatingScale:     event.RatingScale,
			Note:            event.Note,
			RawFileID:       &rawFile.ID,
			CreatedAt:       time.Now().UTC(),
		}).Error; err != nil {
			return err
		}
	}
	return nil
}

func partialDateFields(value *observations.PartialDate) (*time.Time, string) {
	if value == nil || !value.Valid() {
		return nil, ""
	}
	date := value.Value
	return &date, string(value.Precision)
}

// findExistingEvent reports whether the most recent event for the same
// source entry already exists, and whether it records identical progress/rating/note.
// Events without a stable source id always report not existing, meaning they append.
func findExistingEvent(tx *gorm.DB, itemID uuid.UUID, sourceKind string, event observations.MediaEvent) (*models.MediaConsumptionEvent, bool, error) {
	if event.SourceEventID == "" {
		return nil, false, nil
	}
	var existing models.MediaConsumptionEvent
	err := tx.Where("media_item_id = ? and source_kind = ? and source_event_id = ? and event_type = ?",
		itemID, sourceKind, event.SourceEventID, event.EventType).
		Order("event_at desc, created_at desc").
		First(&existing).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	unchanged := existing.EventAt.Equal(event.EventAt) &&
		existing.Unit == event.Unit &&
		floatPtrEqual(existing.Position, event.Position) &&
		floatPtrEqual(existing.Total, event.Total) &&
		floatPtrEqual(existing.Rating, event.Rating) &&
		floatPtrEqual(existing.ProgressPercent, event.ProgressPercent) &&
		floatPtrEqual(existing.RatingScale, event.RatingScale) &&
		existing.Note == event.Note
	return &existing, unchanged, nil
}
