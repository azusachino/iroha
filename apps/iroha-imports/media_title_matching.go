// Title-scoped matching used only where provider ids and bridge hops miss.
package imports

import (
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/google/uuid"
	"golang.org/x/text/unicode/norm"
	"gorm.io/gorm"
)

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
