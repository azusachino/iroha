// Current-progress projection and the helpers that decide it.
package imports

import (
	"errors"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// upsertMediaProgress recomputes the current-progress projection, preferring
// the adapter's rich ProgressState (unit/play_count/last_update/hidden) and
// falling back to flat fields. A cross-source status disagreement is routed to
// the source history instead of silently overwriting.
func upsertMediaProgress(tx *gorm.DB, rawFile models.RawFile, itemID uuid.UUID, media observations.Media) error {
	progress := models.MediaProgress{
		MediaItemID: itemID,
		Status:      media.Status,
		Position:    media.Progress,
		SourceKind:  rawFile.SourceKind,
		UpdatedAt:   time.Now().UTC(),
	}
	progress.StartedOnValue, progress.StartedOnPrecision = partialDateFields(media.StartedOn)
	progress.CompletedOnValue, progress.CompletedOnPrecision = partialDateFields(media.CompletedOn)
	if ps := media.ProgressState; ps != nil {
		progress.Status = ps.Status
		progress.Unit = ps.Unit
		progress.Position = ps.Position
		progress.Total = ps.Total
		progress.ProgressPercent = ps.ProgressPercent
		progress.StartedOnValue, progress.StartedOnPrecision = partialDateFields(ps.StartedOn)
		progress.LastUpdateAt = ps.LastUpdateAt
		progress.CompletedOnValue, progress.CompletedOnPrecision = partialDateFields(ps.CompletedOn)
		progress.PlayCount = ps.PlayCount
		progress.ReadingTimeSeconds = ps.ReadingTimeSeconds
		// Paused/on-hold entries stay status=in_progress but must not surface in
		// the "continue" strip; fold the adapter's Paused flag into the column.
		progress.HiddenFromContinue = ps.HiddenFromContinue || ps.Paused
	}
	if progress.Status == "" {
		progress.Status = mediaUnknownValue
	}
	var existing models.MediaProgress
	result := tx.Where("media_item_id = ?", itemID).First(&existing)
	if errors.Is(result.Error, gorm.ErrRecordNotFound) {
		return tx.Create(&progress).Error
	}
	if result.Error != nil {
		return result.Error
	}
	if existing.SourceKind != "" && existing.SourceKind != rawFile.SourceKind && !mediaProgressSourceWins(rawFile.SourceKind, existing.SourceKind) {
		return nil
	}
	if mediaProgressIsOlder(existing, progress) {
		return nil
	}
	return tx.Model(&existing).Updates(map[string]any{
		"status":                 progress.Status,
		"unit":                   progress.Unit,
		"position":               progress.Position,
		"total":                  progress.Total,
		"progress_percent":       progress.ProgressPercent,
		"started_on_value":       progress.StartedOnValue,
		"started_on_precision":   progress.StartedOnPrecision,
		"last_update_at":         progress.LastUpdateAt,
		"completed_on_value":     progress.CompletedOnValue,
		"completed_on_precision": progress.CompletedOnPrecision,
		"play_count":             progress.PlayCount,
		"reading_time_seconds":   progress.ReadingTimeSeconds,
		"hidden_from_continue":   progress.HiddenFromContinue,
		"source_kind":            progress.SourceKind,
		"updated_at":             progress.UpdatedAt,
	}).Error
}

func mediaProgressIsOlder(existing, incoming models.MediaProgress) bool {
	if existing.SourceKind != incoming.SourceKind || existing.LastUpdateAt == nil {
		return false
	}
	if incoming.LastUpdateAt == nil {
		return true
	}
	return incoming.LastUpdateAt.Before(*existing.LastUpdateAt)
}

func floatPtrEqual(a, b *float64) bool {
	if a == nil || b == nil {
		return a == b
	}
	return *a == *b
}

func itemRoleOrDefault(role string) string {
	if role == "" {
		return mediaItemRole
	}
	return role
}

func canonicalReleaseDate(media observations.Media) (*time.Time, string) {
	if media.ReleaseDateOn != nil && media.ReleaseDateOn.Valid() {
		date := media.ReleaseDateOn.Value
		return &date, string(media.ReleaseDateOn.Precision)
	}
	if media.ReleaseDate != nil {
		return media.ReleaseDate, string(observations.DatePrecisionDay)
	}
	return nil, ""
}

// titleCandidates adapts provider title claims to the pure projection contract
// in i18n, which owns the title policy and deliberately depends on no provider
// or persistence package.
func titleCandidates(titles []observations.MediaTitle) []i18n.TitleCandidate {
	candidates := make([]i18n.TitleCandidate, 0, len(titles))
	for _, title := range titles {
		if title.Title == "" {
			continue
		}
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
	return candidates
}
