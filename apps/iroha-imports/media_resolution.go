package imports

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type mediaResolution struct {
	ItemID     uuid.UUID
	MatchedBy  string
	Confidence *float64
	Explicit   bool
	OwnsItem   bool
}

const (
	MediaDecisionAttach       = "attach"
	MediaDecisionKeepSeparate = "keep_separate"
	MediaDecisionUndo         = "undo"
)

// MediaMatchingDecisionInput is the agent-facing write contract for an
// explicit provider identity choice. TargetItemID is the source-owned item for
// keep_separate and undo; attach points it at the selected canonical item.
type MediaMatchingDecisionInput struct {
	Provider     string
	ExternalID   string
	TargetItemID uuid.UUID
	DecisionKind string
}

// RecordMediaMatchingDecision applies and records an explicit identity
// choice. The provider ref is moved transactionally, so the next replay finds
// the same item before consulting any bridge or title heuristic.
func (s *Service) RecordMediaMatchingDecision(input MediaMatchingDecisionInput) (models.MediaMatchingDecision, error) {
	var decision models.MediaMatchingDecision
	err := s.db.Transaction(func(tx *gorm.DB) error {
		var ref models.MediaExternalRef
		if err := tx.Where("provider = ? and external_id = ?", input.Provider, input.ExternalID).First(&ref).Error; err != nil {
			return fmt.Errorf("provider ref %s/%s: %w", input.Provider, input.ExternalID, err)
		}
		if input.TargetItemID == uuid.Nil {
			return errors.New("matching decision target item is required")
		}
		var target models.MediaItem
		if err := tx.First(&target, "id = ?", input.TargetItemID).Error; err != nil {
			return fmt.Errorf("matching decision target item: %w", err)
		}
		if input.DecisionKind != MediaDecisionAttach && input.DecisionKind != MediaDecisionKeepSeparate && input.DecisionKind != MediaDecisionUndo {
			return fmt.Errorf("invalid matching decision kind %q", input.DecisionKind)
		}

		var previous models.MediaMatchingDecision
		previousResult := tx.Where("provider = ? and external_id = ?", input.Provider, input.ExternalID).
			Order("created_at desc, id desc").First(&previous)
		if previousResult.Error != nil && !errors.Is(previousResult.Error, gorm.ErrRecordNotFound) {
			return previousResult.Error
		}
		sourceItemID := ref.ScopeID
		if previousResult.Error == nil {
			sourceItemID = previous.SourceItemID
		}
		if sourceItemID == uuid.Nil {
			return errors.New("matching decision source item is required")
		}

		id, err := ids.New()
		if err != nil {
			return err
		}
		decision = models.MediaMatchingDecision{
			ID: id, Provider: input.Provider, ExternalID: input.ExternalID,
			SourceItemID: sourceItemID, TargetItemID: input.TargetItemID,
			DecisionKind: input.DecisionKind, PreviousMatchedBy: ref.MatchedBy,
			PreviousConfidence: ref.Confidence, CreatedAt: time.Now().UTC(),
		}
		if err := tx.Create(&decision).Error; err != nil {
			return err
		}
		updates := map[string]any{"scope_id": input.TargetItemID, "matched_by": mediaMatchDecision, "confidence": nil}
		if input.DecisionKind == MediaDecisionUndo || input.DecisionKind == MediaDecisionKeepSeparate {
			updates["scope_id"] = sourceItemID
		}
		return tx.Model(&models.MediaExternalRef{}).
			Where("provider = ? and external_id = ?", input.Provider, input.ExternalID).
			Updates(updates).Error
	})
	return decision, err
}

func latestMediaMatchingDecision(tx *gorm.DB, provider, externalID string) (*models.MediaMatchingDecision, error) {
	var decision models.MediaMatchingDecision
	result := tx.Where("provider = ? and external_id = ?", provider, externalID).
		Order("created_at desc, id desc").First(&decision)
	if errors.Is(result.Error, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if result.Error != nil {
		return nil, result.Error
	}
	return &decision, nil
}

// mediaProgressSourceWins keeps the current projection deterministic when
// providers disagree. The losing observation remains in state history and can
// be selected later without re-fetching the source.
func mediaProgressSourceWins(incoming, existing string) bool {
	if incoming == existing {
		return true
	}
	incomingPriority := mediaProgressSourcePriority(incoming)
	existingPriority := mediaProgressSourcePriority(existing)
	if incomingPriority != existingPriority {
		return incomingPriority > existingPriority
	}
	return incoming < existing
}

func mediaProgressSourcePriority(source string) int {
	switch strings.ToLower(source) {
	case "manual", "web", "telegram":
		return 3
	case "anilist", "drifter", "weread", "hardcover", "media_sync_drifter":
		return 2
	case "bangumi":
		return 1
	default:
		return 0
	}
}

// passes the length check, and those are not duplicates.
