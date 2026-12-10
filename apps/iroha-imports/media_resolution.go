package imports

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	mediaMatchProviderID = "provider_id"
	mediaMatchBridge     = "bridge_ref"
	mediaMatchTitleYear  = "title_year"
	mediaMatchDecision   = "matching_decision"
	// titleYearToleranceDays widens the release-date match from "same
	// calendar year" to a symmetric window: different providers frequently
	// anchor a work's release date to different events (first chapter vs
	// first volume vs anime adaptation air date), so the same real work can
	// legitimately show up with release dates a year apart across providers.
	titleYearToleranceDays = 400

	// mediaTitleYearConfidence marks a title/date match as heuristic --
	// lower than the implicit 1.0 of an exact provider ref or bridge hit.
	mediaTitleYearConfidence = 0.7
)

// MediaRefBridge contains the two locally cached hops used by the media
// resolver: provider ref -> MAL, then MAL -> AniList. Keeping the cache behind
// this small interface makes refresh policy independent from persistence.
type MediaRefBridge interface {
	Lookup(provider, externalID string) (observations.MediaExternalRef, bool)
}

// StaticMediaRefBridge is populated by a cache refresh job or a test fixture.
// It deliberately returns only exact mappings; fuzzy matching never belongs
// in this bridge.
type StaticMediaRefBridge map[string]observations.MediaExternalRef

func (b StaticMediaRefBridge) Lookup(provider, externalID string) (observations.MediaExternalRef, bool) {
	ref, ok := b[provider+"/"+externalID]
	return ref, ok
}

// TwoHopMediaRefBridge makes the concrete Bangumi -> MAL -> AniList chain
// explicit. The maps are refreshed outside the importer and can be swapped
// atomically by the worker when a newer cache is available.
type TwoHopMediaRefBridge struct {
	BangumiToMAL map[string]string
	MALToAniList map[string]string
}

// mediaRefBridgeRow mirrors tb_media_ref_bridge (migration 00012).
type mediaRefBridgeRow struct {
	Hop      string
	SourceID string
	TargetID string
}

// LoadTwoHopMediaRefBridgeFromDB loads both hops from tb_media_ref_bridge in
// one query into an in-memory map, same shape as the old file-based loader --
// scripts/build_media_bridge.py populates that table instead of writing
// JSON files now. An empty or missing table degrades the same way an unset
// bridge always has: Lookup just returns not-found and resolution falls
// through to the title+year matching rule and may create a separate
// source-owned item.
func LoadTwoHopMediaRefBridgeFromDB(db *gorm.DB) (TwoHopMediaRefBridge, error) {
	bridge := TwoHopMediaRefBridge{
		BangumiToMAL: make(map[string]string),
		MALToAniList: make(map[string]string),
	}
	var rows []mediaRefBridgeRow
	if err := db.Table("tb_media_ref_bridge").
		Select("hop, source_id, target_id").
		Find(&rows).Error; err != nil {
		return TwoHopMediaRefBridge{}, fmt.Errorf("load media ref bridge: %w", err)
	}
	for _, row := range rows {
		switch row.Hop {
		case "bangumi_to_mal":
			bridge.BangumiToMAL[row.SourceID] = row.TargetID
		case "mal_to_anilist":
			bridge.MALToAniList[row.SourceID] = row.TargetID
		}
	}
	return bridge, nil
}

// ReloadableMediaRefBridge wraps a TwoHopMediaRefBridge behind an atomic
// pointer so a background refresh (see iroha-job's runMediaBridgeRefresh)
// can swap in freshly built rows without a process restart, while an
// in-flight import job's Lookup calls never observe a half-swapped bridge.
// scripts/build_media_bridge.py upserting new rows takes effect on this
// process's next Reload, not immediately -- there is still no push
// notification, just a periodic pull.
type ReloadableMediaRefBridge struct {
	current atomic.Pointer[TwoHopMediaRefBridge]
}

// NewReloadableMediaRefBridge performs the first load synchronously so
// startup fails fast on a real DB error instead of silently running with an
// empty bridge.
func NewReloadableMediaRefBridge(db *gorm.DB) (*ReloadableMediaRefBridge, error) {
	r := &ReloadableMediaRefBridge{}
	if err := r.Reload(db); err != nil {
		return nil, err
	}
	return r, nil
}

func (r *ReloadableMediaRefBridge) Reload(db *gorm.DB) error {
	bridge, err := LoadTwoHopMediaRefBridgeFromDB(db)
	if err != nil {
		return err
	}
	r.current.Store(&bridge)
	return nil
}

func (r *ReloadableMediaRefBridge) Lookup(provider, externalID string) (observations.MediaExternalRef, bool) {
	current := r.current.Load()
	if current == nil {
		return observations.MediaExternalRef{}, false
	}
	return current.Lookup(provider, externalID)
}

// UpsertMediaRefBridge writes one hop's source->target mapping into
// tb_media_ref_bridge, updating target_id/updated_at on conflict. Used by
// cmd/iroha-media-bridge-sync (the automated CronJob refresh) and available
// to any other caller that needs to write this table without duplicating
// its shape.
func UpsertMediaRefBridge(db *gorm.DB, hop string, mapping map[string]string) error {
	if len(mapping) == 0 {
		return nil
	}
	rows := make([]mediaRefBridgeRow, 0, len(mapping))
	for sourceID, targetID := range mapping {
		rows = append(rows, mediaRefBridgeRow{Hop: hop, SourceID: sourceID, TargetID: targetID})
	}
	return db.Table("tb_media_ref_bridge").
		Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "hop"}, {Name: "source_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"target_id", "updated_at"}),
		}).
		Create(&rows).Error
}

func (b TwoHopMediaRefBridge) Lookup(provider, externalID string) (observations.MediaExternalRef, bool) {
	if provider == "bangumi" {
		malID, ok := b.BangumiToMAL[externalID]
		if !ok {
			return observations.MediaExternalRef{}, false
		}
		anilistID, ok := b.MALToAniList[malID]
		if !ok {
			return observations.MediaExternalRef{Provider: "mal", ExternalID: malID, MatchedBy: mediaMatchBridge}, true
		}
		return observations.MediaExternalRef{Provider: "anilist", ExternalID: anilistID, MatchedBy: mediaMatchBridge}, true
	}
	if provider == "mal" {
		anilistID, ok := b.MALToAniList[externalID]
		if !ok {
			return observations.MediaExternalRef{}, false
		}
		return observations.MediaExternalRef{Provider: "anilist", ExternalID: anilistID, MatchedBy: mediaMatchBridge}, true
	}
	return observations.MediaExternalRef{}, false
}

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
// passes the length check, and those are not duplicates.
const titlePrefixMinRunes = 12

// titleRemainderMinRunes rejects a prefix match when the "extra" content on
// the longer title is too short to plausibly be an omitted subtitle clause.
// This is the general-purpose backstop titleSeasonMarkerPattern's keyword
// list can't be: a franchise doesn't have to spell "Season 2" to mean it --
// Gintama's sequels are literally the base title plus a single mark (銀魂
// -> 銀魂゜, then 銀魂°), which is 1 rune and matches no keyword pattern.
// Measured directly against every case found in prod: every false-positive
// remainder (season/part markers) was 1-7 runes; every genuine omitted
// subtitle was 25+ runes. 10 sits in the gap between them.
const titleRemainderMinRunes = 10

// titleSeasonMarkerPattern matches season/part/cour markers so a prefix
// match can be rejected when the "extra" content on the longer title is one
// of these -- verified necessary against real prod false positives ("My
// Hero Academia" vs "My Hero Academia Season 2", "進撃の巨人 第三季" vs
// "... 第三季 Part.2", "Komi Can't Communicate" vs "... Part 2"): a missing
// season/part marker means "different installment of the same franchise,"
// the opposite of a duplicate, and no rune-count threshold can distinguish
// that from a genuinely omitted subtitle -- the trailing content itself has
// to be inspected. Matched against the remainder after the shared prefix,
// which has already been through normalizeMediaTitle (NFKC-folded, lowered,
// whitespace-stripped), so "Season 2" arrives as "season2".
var titleSeasonMarkerPattern = regexp.MustCompile(
	// A leading separator is common before the marker itself -- "Title:
	// Season 2", "Title - Part 2" -- and normalizeMediaTitle strips the
	// spaces around it, so the remainder can start with the bare separator
	// rune butted against the keyword ("...naken:season2..."). Verified
	// real case: "Ore dake Level Up na Ken: Season 2 - Arise from the
	// Shadow" vs "Ore dake Level Up na Ken" -- without the optional leading
	// separator, the anchor never lines up with the keyword.
	`^[:\-,，、]?(season|part|cour|ova|movie|special|finalseason)[.\-:]?\d*` +
		`|^[:\-,，、]?第[0-9〇一二三四五六七八九十百]+[期部季話话弾巻篇]` +
		`|^[:\-,，、]?(最終季|最终季|劇場版|完結編|完结篇|終章|终章)`,
)

// titlePrefixCandidates finds items in scope whose title is a strict prefix
// or superset of one of media's own titles -- the case exact matching can't
// cover: one provider's title running straight to the end where the other
// has an additional trailing tilde-delimited subtitle (verified real case:
// Bangumi's title for a manga was AniList's title with
// "～世界最強はオレだけど、世界最カワは妹に違いない～" entirely absent,
// not reformatted). Deliberately never used for auto-attach -- see the
// call site in resolveMediaItem.
func titlePrefixCandidates(tx *gorm.DB, media observations.Media) ([]uuid.UUID, error) {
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
		rowNorm := normalizeMediaTitle(row.Title)
		matched := false
		for incoming := range normalizedIncoming {
			if titlePrefixMatch(incoming, rowNorm) {
				matched = true
				break
			}
		}
		if !matched {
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

// titlePrefixMatch reports whether a and b are the same string up to the
// point where the shorter one ends -- i.e. one is a strict prefix of the
// other -- and that shared prefix meets titlePrefixMinRunes. Equal strings
// return false: that's an exact match, already handled by
// titleYearCandidates, and treating it as a "prefix" here would just
// duplicate that candidate into the lower-confidence pool.
func titlePrefixMatch(a, b string) bool {
	if a == b {
		return false
	}
	shorter, longer := a, b
	if len([]rune(a)) > len([]rune(b)) {
		shorter, longer = b, a
	}
	if len([]rune(shorter)) < titlePrefixMinRunes {
		return false
	}
	if !strings.HasPrefix(longer, shorter) {
		return false
	}
	remainder := longer[len(shorter):]
	if len([]rune(remainder)) < titleRemainderMinRunes {
		return false
	}
	return !titleSeasonMarkerPattern.MatchString(remainder)
}

func mediaTypeOrDefault(mediaType string) string {
	if mediaType == "" {
		return mediaUnknownValue
	}
	return mediaType
}

// parenAnnotationPattern and angleAnnotationPattern locate bracketed spans
// that MIGHT be reading-gloss annotations. NFKC folds fullwidth parens to
// ASCII "()" before either pattern runs, so parenAnnotationPattern only
// needs to match one paren style; the CJK angle-bracket style is separate.
var (
	parenAnnotationPattern = regexp.MustCompile(`\(([^()]*)\)`)
	angleAnnotationPattern = regexp.MustCompile(`《([^《》]*)》`)
	// pureKanaPattern is what actually decides whether a bracketed span gets
	// stripped: only if its content is entirely hiragana/katakana (plus the
	// katakana long-vowel mark ー and middle dot ・), i.e. a phonetic reading
	// gloss with no identity-bearing content. A blanket "strip anything
	// bracketed" is unsafe -- verified: it collapsed "薬屋のひとりごと（第二期）"
	// (a real Season 2 marker in kanji) onto "薬屋のひとりごと" (Season 1), and
	// "Fullmetal Alchemist (2003)" onto "... (2009)", a different remake.
	// Kanji, digits, and Latin letters all fail this pattern and are left in
	// place, keeping such disambiguators distinct.
	pureKanaPattern = regexp.MustCompile(`^[\p{Hiragana}\p{Katakana}ー・]*$`)
)

func stripKanaOnlyAnnotations(title string) string {
	strip := func(re *regexp.Regexp, s string) string {
		return re.ReplaceAllStringFunc(s, func(match string) string {
			if sub := re.FindStringSubmatch(match); len(sub) == 2 && pureKanaPattern.MatchString(sub[1]) {
				return ""
			}
			return match
		})
	}
	title = strip(parenAnnotationPattern, title)
	title = strip(angleAnnotationPattern, title)
	return title
}

// normalizeMediaTitle builds a comparison-only key, never a display value:
// it removes whitespace entirely rather than collapsing it, because
// providers disagree on whether a space separates a title from a
// tilde/dash-delimited subtitle (verified against a real prod pair --
// "...好きすぎる～真摯..." vs "...好きすぎる ～真摯..." -- the extra space
// isn't redundant on either side, so collapsing runs of whitespace to one
// space each still leaves them unequal; only removing whitespace altogether
// makes them comparable).
func normalizeMediaTitle(title string) string {
	folded := norm.NFKC.String(title)
	stripped := stripKanaOnlyAnnotations(folded)
	return strings.Join(strings.Fields(strings.ToLower(stripped)), "")
}

func errorsIsNotFound(err error) bool { return errors.Is(err, gorm.ErrRecordNotFound) }

func requireMediaResolution(resolution mediaResolution) error {
	if resolution.ItemID == uuid.Nil {
		return fmt.Errorf("media resolution has no item")
	}
	return nil
}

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
