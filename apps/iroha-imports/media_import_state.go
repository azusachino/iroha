// Media state updates and typed state history.
package imports

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	coreimports "github.com/azusachino/iroha/apps/iroha-core/imports"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func persistMediaStateUpdate(tx *gorm.DB, rawFile models.RawFile, snapshot models.ImportSnapshot, itemID uuid.UUID, update observations.MediaStateUpdate) error {
	if update.SourceEventID == "" {
		return errors.New("media provider activity missing source event id")
	}
	if update.EffectiveAt.IsZero() {
		return fmt.Errorf("media provider activity %q is missing effective_at", update.SourceEventID)
	}
	update.EffectiveAt = update.EffectiveAt.UTC()
	fingerprintBytes, err := json.Marshal(update)
	if err != nil {
		return err
	}
	digest := sha256.Sum256(fingerprintBytes)
	fingerprint := hex.EncodeToString(digest[:])
	const sourceKind = coreimports.KindAniList
	var existing models.MediaStateHistory
	result := tx.Where("media_item_id = ? and source_kind = ? and source_event_id = ?", itemID, sourceKind, update.SourceEventID).
		Order("observed_at desc, created_at desc, id desc").First(&existing)
	if result.Error == nil && existing.StateFingerprint == fingerprint {
		return nil
	}
	if result.Error != nil && !errors.Is(result.Error, gorm.ErrRecordNotFound) {
		return result.Error
	}
	observedAt := rawFile.CreatedAt
	if observedAt.IsZero() {
		observedAt = time.Now().UTC()
	}
	if rawFile.ObservedAt != nil {
		observedAt = *rawFile.ObservedAt
	}
	if snapshot.TakenAt != nil && !snapshot.TakenAt.IsZero() {
		observedAt = *snapshot.TakenAt
	}
	id, err := ids.New()
	if err != nil {
		return err
	}
	return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&models.MediaStateHistory{
		ID:               id,
		MediaItemID:      itemID,
		SourceKind:       sourceKind,
		SourceEventID:    update.SourceEventID,
		ObservedAt:       observedAt.UTC(),
		EffectiveAt:      &update.EffectiveAt,
		TimeBasis:        "provider_activity",
		ChangeKind:       "provider_activity",
		StateFingerprint: fingerprint,
		Status:           update.Status,
		Unit:             update.Unit,
		Position:         update.Position,
		Total:            update.Total,
		ProgressPercent:  update.ProgressPercent,
		Rating:           update.Rating,
		RatingScale:      update.RatingScale,
		Note:             update.Note,
		RepeatCount:      update.RepeatCount,
		RawFileID:        &rawFile.ID,
		CreatedAt:        time.Now().UTC(),
	}).Error
}

// persistMediaStateHistory records the provider's typed current state. The
// fingerprint is calculated from canonical fields, so repeated snapshots and
// reprocessing do not create a second observation. A provider record timestamp
// remains ordering/provenance only; observed_at is when Iroha saw the state.
func persistMediaStateHistory(tx *gorm.DB, rawFile models.RawFile, snapshot models.ImportSnapshot, itemID uuid.UUID, media observations.Media) error {
	observedAt := rawFile.CreatedAt
	if observedAt.IsZero() {
		observedAt = time.Now().UTC()
	}
	if rawFile.ObservedAt != nil {
		observedAt = *rawFile.ObservedAt
	}
	if snapshot.TakenAt != nil && !snapshot.TakenAt.IsZero() {
		observedAt = *snapshot.TakenAt
	}
	observedAt = observedAt.UTC()
	sourceEventID := media.StateSourceID
	if sourceEventID == "" {
		sourceEventID = media.ExternalID
	}
	startedValue, startedPrecision := partialDateFields(media.StartedOn)
	completedValue, completedPrecision := partialDateFields(media.CompletedOn)
	state := struct {
		Status               string
		Unit                 string
		Position             *float64
		Total                *float64
		ProgressPercent      *float64
		Rating               *float64
		RatingScale          *float64
		Note                 string
		RepeatCount          int
		StartedOnValue       *time.Time
		StartedOnPrecision   string
		CompletedOnValue     *time.Time
		CompletedOnPrecision string
	}{
		Status: media.Status, Position: media.Progress, Rating: media.Score, Note: media.StateNote,
		StartedOnValue: startedValue, StartedOnPrecision: startedPrecision,
		CompletedOnValue: completedValue, CompletedOnPrecision: completedPrecision,
	}
	if media.ProgressState != nil {
		state.Status = media.ProgressState.Status
		state.Unit = media.ProgressState.Unit
		state.Position = media.ProgressState.Position
		state.Total = media.ProgressState.Total
		state.ProgressPercent = media.ProgressState.ProgressPercent
		state.RepeatCount = media.ProgressState.PlayCount
		if state.StartedOnValue == nil {
			state.StartedOnValue, state.StartedOnPrecision = partialDateFields(media.ProgressState.StartedOn)
		}
		if state.CompletedOnValue == nil {
			state.CompletedOnValue, state.CompletedOnPrecision = partialDateFields(media.ProgressState.CompletedOn)
		}
	}
	state.RatingScale = media.StateRatingScale
	effectiveOnValue, effectiveOnPrecision := (*time.Time)(nil), ""
	if state.CompletedOnPrecision == string(observations.DatePrecisionDay) {
		effectiveOnValue, effectiveOnPrecision = state.CompletedOnValue, state.CompletedOnPrecision
	}
	fingerprintBytes, err := json.Marshal(state)
	if err != nil {
		return err
	}
	digest := sha256.Sum256(fingerprintBytes)
	fingerprint := hex.EncodeToString(digest[:])

	var existing models.MediaStateHistory
	result := tx.Where("media_item_id = ? and source_kind = ? and source_event_id = ?", itemID, rawFile.SourceKind, sourceEventID).
		Order("observed_at desc, created_at desc, id desc").First(&existing)
	if result.Error == nil && existing.StateFingerprint == fingerprint {
		return nil
	}
	if result.Error != nil && !errors.Is(result.Error, gorm.ErrRecordNotFound) {
		return result.Error
	}
	changeKind := "snapshot"
	if result.Error == nil {
		changeKind = "changed"
	}
	// Provider timestamps describe when the upstream record changed, but a
	// current list snapshot is not an activity event. Keep that timestamp as
	// provenance only; the state observation itself is still Iroha-observed
	// until a connector supplies a real provider activity record.
	timeBasis := "iroha_observed"
	var providerRecordedAt *time.Time
	if media.ProgressState != nil && media.ProgressState.LastUpdateAt != nil {
		providerRecordedAt = media.ProgressState.LastUpdateAt
	}
	if effectiveOnPrecision == string(observations.DatePrecisionDay) {
		timeBasis = "source_date"
	}
	id, err := ids.New()
	if err != nil {
		return err
	}
	result = tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&models.MediaStateHistory{
		ID: id, MediaItemID: itemID, SourceKind: rawFile.SourceKind, SourceEventID: sourceEventID,
		ObservedAt: observedAt, TimeBasis: timeBasis, ChangeKind: changeKind, StateFingerprint: fingerprint,
		Status: state.Status, Unit: state.Unit, Position: state.Position, Total: state.Total,
		ProgressPercent: state.ProgressPercent, Rating: state.Rating, RatingScale: state.RatingScale,
		Note: state.Note, RepeatCount: state.RepeatCount, StartedOnValue: state.StartedOnValue,
		StartedOnPrecision: state.StartedOnPrecision, CompletedOnValue: state.CompletedOnValue,
		CompletedOnPrecision: state.CompletedOnPrecision, EffectiveOnValue: effectiveOnValue,
		EffectiveOnPrecision: effectiveOnPrecision, ProviderRecordedAt: providerRecordedAt,
		RawFileID: &rawFile.ID, CreatedAt: time.Now().UTC(),
	})
	if result.Error != nil {
		return result.Error
	}
	// The raw-file-scoped fingerprint index makes concurrent retries of the
	// same snapshot idempotent without preventing a legitimate A -> B -> A
	// state transition across later observations.
	return nil
}
