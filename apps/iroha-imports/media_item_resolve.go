// Resolving a provider observation onto an existing media item.
package imports

import (
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func resolveMediaItem(tx *gorm.DB, media observations.Media, bridge MediaRefBridge) (mediaResolution, error) {
	// The media's own identity is the primary ref; adapters may or may not
	// also echo it into ExternalRefs, so check it explicitly to avoid
	// re-creating a duplicate item (and tripping the unique ref constraint)
	// on every sync of the same entry.
	refs := append([]observations.MediaExternalRef{{Provider: media.Provider, ExternalID: media.ExternalID}}, media.ExternalRefs...)
	for _, ref := range refs {
		decision, err := latestMediaMatchingDecision(tx, ref.Provider, ref.ExternalID)
		if err != nil {
			return mediaResolution{}, err
		}
		if decision != nil {
			return mediaResolution{ItemID: decision.TargetItemID, MatchedBy: mediaMatchDecision, Explicit: true, OwnsItem: decision.SourceItemID == decision.TargetItemID}, nil
		}
	}
	for _, ref := range refs {
		matched, err := findExternalRef(tx, ref.Provider, ref.ExternalID)
		if err != nil {
			return mediaResolution{}, err
		}
		if matched != nil {
			return mediaResolution{ItemID: matched.ScopeID, MatchedBy: mediaMatchProviderID, Confidence: ref.Confidence}, nil
		}
	}
	if bridge != nil {
		for _, ref := range refs {
			bridgeRef, ok := bridge.Lookup(ref.Provider, ref.ExternalID)
			if !ok {
				continue
			}
			matched, err := findExternalRef(tx, bridgeRef.Provider, bridgeRef.ExternalID)
			if err != nil {
				return mediaResolution{}, err
			}
			if matched != nil {
				return mediaResolution{ItemID: matched.ScopeID, MatchedBy: mediaMatchBridge, Confidence: bridgeRef.Confidence}, nil
			}
		}
	}

	if media.MediaType == "book" {
		// ADR-0011 §5: Disable generic title/year auto-attachment for book adapters.
		// Ambiguous or separate book editions remain separate source-owned records
		// rather than collapsing into existing items.
		return mediaResolution{}, nil
	}

	candidates, err := titleYearCandidates(tx, media)
	if err != nil {
		return mediaResolution{}, err
	}
	switch len(candidates) {
	case 0:
		// No exact-normalized-title match. One more, lower-confidence check:
		// a provider sometimes omits a work's trailing tilde-delimited
		// subtitle entirely rather than reformatting it (verified: Bangumi's
		// "original" title for a real manga was an exact prefix of AniList's,
		// missing "～世界最強はオレだけど、世界最カワは妹に違いない～"
		// wholesale). That's too risky to auto-attach on alone -- two
		// different works could share a long, specific opening clause and
		// diverge only in the subtitle, which is exactly the collision
		// TestNormalizeMediaTitle_CanonicalKeyCollisionSafety guards against
		// for bracketed content. So a prefix match never attaches
		// automatically, regardless of how many candidates it finds. The
		// caller creates a separate source-owned item without interruption.
		prefixCandidates, err := titlePrefixCandidates(tx, media)
		if err != nil {
			return mediaResolution{}, err
		}
		_ = prefixCandidates
	case 1:
		// Unambiguous: exactly one existing item matches title, media type,
		// and release date within tolerance. Attach to it instead of minting
		// a duplicate.
		confidence := mediaTitleYearConfidence
		return mediaResolution{ItemID: candidates[0], MatchedBy: mediaMatchTitleYear, Confidence: &confidence}, nil
	default:
		// Ambiguous: more than one existing item matches. Auto-attaching
		// could silently merge into the wrong one, so let a fresh source-owned
		// item be created, same as the no-candidate case.
	}
	return mediaResolution{}, nil
}

func findExternalRef(tx *gorm.DB, provider, externalID string) (*models.MediaExternalRef, error) {
	if provider == "" || externalID == "" {
		return nil, nil
	}
	var ref models.MediaExternalRef
	result := tx.Where("provider = ? and external_id = ?", provider, externalID).First(&ref)
	if errorsIsNotFound(result.Error) {
		return nil, nil
	}
	if result.Error != nil {
		return nil, result.Error
	}
	return &ref, nil
}

// scopedTitleCandidateRows fetches every (scope_id, title) row in the same
// media_type/item_role/release-date-window scope as media -- the shared
// fetch behind both titleYearCandidates (exact match) and
// titlePrefixCandidates (prefix match). See titleYearCandidates for why
// title filtering happens in Go instead of SQL.
func scopedTitleCandidateRows(tx *gorm.DB, media observations.Media) ([]struct {
	ScopeID uuid.UUID
	Title   string
}, error,
) {
	var rows []struct {
		ScopeID uuid.UUID
		Title   string
	}
	if media.ReleaseDate == nil {
		return rows, nil
	}
	windowStart := media.ReleaseDate.AddDate(0, 0, -titleYearToleranceDays)
	windowEnd := media.ReleaseDate.AddDate(0, 0, titleYearToleranceDays)
	// media_type/item_role must match too: the same franchise legitimately
	// has separate items (an anime season and its manga adaptation, a TV
	// series and its movie) that share a title and a nearby release date but
	// must never be merged into each other.
	err := tx.Table("tb_media_titles").Select("tb_media_titles.scope_id, tb_media_titles.title").
		Joins("join tb_media_items on tb_media_items.id = tb_media_titles.scope_id").
		Where("tb_media_titles.scope_type = ? and tb_media_items.media_type = ? and tb_media_items.item_role = ? and tb_media_items.release_date between ? and ?",
			mediaScopeType, mediaTypeOrDefault(media.MediaType), itemRoleOrDefault(media.ItemRole), windowStart, windowEnd).
		Find(&rows).Error
	return rows, err
}

// incomingTitleSet dedupes and normalizes media's own title + alternate
// titles into a lookup set, keyed by their normalized form.
func incomingTitleSet(media observations.Media) map[string]struct{} {
	titles := make([]string, 0, len(media.Titles)+1)
	if media.Title != "" {
		titles = append(titles, media.Title)
	}
	for _, title := range media.Titles {
		if title.Title != "" {
			titles = append(titles, title.Title)
		}
	}
	normalized := make(map[string]struct{}, len(titles))
	for _, title := range titles {
		if key := normalizeMediaTitle(title); key != "" {
			normalized[key] = struct{}{}
		}
	}
	return normalized
}

func titleYearCandidates(tx *gorm.DB, media observations.Media) ([]uuid.UUID, error) {
	normalizedIncoming := incomingTitleSet(media)
	if len(normalizedIncoming) == 0 {
		return nil, nil
	}
	rows, err := scopedTitleCandidateRows(tx, media)
	if err != nil {
		return nil, err
	}
	result := make([]uuid.UUID, 0, len(rows))
	seenIDs := make(map[uuid.UUID]struct{}, len(rows))
	for _, row := range rows {
		if _, ok := normalizedIncoming[normalizeMediaTitle(row.Title)]; !ok {
			continue
		}
		if _, ok := seenIDs[row.ScopeID]; ok {
			continue
		}
		seenIDs[row.ScopeID] = struct{}{}
		result = append(result, row.ScopeID)
	}
	return result, nil
}

// titlePrefixMinRunes bounds how short a shared prefix can be before two
// titles are considered a prefix match. It is a hardcoded heuristic, not a
// guarantee -- tuned against two real prod pairs (needed to accept a
// 14-rune shared prefix, needed to reject a 7-rune one) and nothing more
// rigorous than that. This mechanism never auto-attaches (see
// resolveMediaItem), so it cannot create a bad merge; a match remains a
// separate source-owned item. It is still just a tuned number, and
// titleSeasonMarkerSuffix
// below exists precisely because the number alone was verified insufficient:
// at this threshold "My Hero Academia" vs "My Hero Academia Season 2" also
