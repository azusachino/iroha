// Resolving a provider label or enum onto a catalog entry.
package i18n

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// synonymMatch records which catalog entry and which declared language a
// normalized label matched.
type synonymMatch struct {
	entryIndex int
	lang       Language
}

var (
	activityEntryIndex   = buildActivityEntryIndex()
	activitySynonymIndex = buildActivitySynonymIndex()
)

// ActivityEntries returns a copy of the canonical catalog in declaration order.
// Callers must treat the returned entries as read-only.
func ActivityEntries() []ActivityEntry {
	entries := make([]ActivityEntry, len(activityEntries))
	copy(entries, activityEntries)
	return entries
}

// ResolveActivity reads a raw activity label in the context of the workout it
// came from and returns the canonical classification.
//
// Matching is exact against the catalog: labels are trimmed, case-folded, have
// the HealthKit enum prefix removed, and have separator characters dropped, but
// a label must equal a whole synonym. Substring matching is deliberately absent
// so user-authored titles such as "朝ラン 10km" stay verbatim.
//
// A bare family label ("Run", "ラン", "跑步", "Walk", "Ride") is promoted to its
// indoor sibling only when Indoor is explicitly true, and to its outdoor sibling
// only when Indoor is explicitly false or a GPS route exists. Without that
// evidence the family canonical is returned unchanged: no location is inferred.
func ResolveActivity(raw string, ctx ActivityContext) ActivityClassification {
	label := strings.TrimSpace(raw)
	if label == "" {
		return classificationFromEntry(entryIndexForKey(ActivityKeyWorkoutGeneric), true, LangUnknown)
	}
	if match, ok := activitySynonymIndex[normalizeActivityLabel(label)]; ok {
		entry := activityEntries[match.entryIndex]
		if entry.Location == ActivityLocationFamily {
			return classificationFromEntry(promoteFamilyEntry(match.entryIndex, ctx), true, match.lang)
		}
		return classificationFromEntry(match.entryIndex, true, match.lang)
	}

	sport := InferSportType(label)
	if sport == "" {
		sport = SportOther
	}
	return ActivityClassification{
		CanonicalKey:   ActivityKeyCustom,
		SportType:      sport,
		IsIndoor:       ctx.Indoor != nil && *ctx.Indoor,
		CanonicalTitle: raw,
		IsSystemLabel:  false,
		MatchedLang:    DetectScript(label),
	}
}

// InferSportType classifies a free-form label by keyword, returning a canonical
// sport slug or "" when nothing matches. It is the fallback for labels outside
// the catalog (for example "Trail Running 12km"); callers that need a concrete
// bucket should map "" to SportOther themselves.
//
// Latin keywords match whole tokens, so "Brunch" is not a run and "15km" is not
// "5k". Han and kana keywords have no word boundaries and match as substrings,
// except katakana, which must not touch other katakana ("ランチ" is lunch, not
// a run). A bare distance is the weakest evidence and is consulted only when no
// sport keyword matches.
func InferSportType(raw string) string {
	lower := strings.ToLower(raw)
	tokens := sportTokens(raw)
	for _, rule := range sportKeywordRules {
		for _, keyword := range rule.keywords {
			if matchSportKeyword(lower, tokens, keyword) {
				return rule.sport
			}
		}
	}
	for _, distance := range runDistanceTokens {
		if strings.Contains(tokens, sportTokens(distance)) {
			return SportRun
		}
	}
	return ""
}

// matchSportKeyword reports whether keyword occurs in lower. tokens is lower
// reduced to space-separated letter/digit runs, padded with spaces.
func matchSportKeyword(lower, tokens, keyword string) bool {
	if keyword == "" {
		return false
	}
	if !isLatinKeyword(keyword) {
		return containsBounded(lower, keyword)
	}
	return strings.Contains(tokens, sportTokens(keyword))
}

// sportTokens reduces text to its lowercase words, separated and surrounded by
// single spaces. Words split at any non-alphanumeric rune and at a lower-to-upper
// camel-case step, so "FunctionalStrengthTraining" and "fitness_gaming" yield
// the same words as their spaced forms.
func sportTokens(text string) string {
	var b strings.Builder
	b.WriteByte(' ')
	var prev rune
	for _, r := range text {
		switch {
		case !unicode.IsLetter(r) && !unicode.IsDigit(r):
			if !strings.HasSuffix(b.String(), " ") {
				b.WriteByte(' ')
			}
		default:
			if unicode.IsUpper(r) && unicode.IsLower(prev) {
				b.WriteByte(' ')
			}
			b.WriteRune(unicode.ToLower(r))
		}
		prev = r
	}
	if !strings.HasSuffix(b.String(), " ") {
		b.WriteByte(' ')
	}
	return b.String()
}

func isLatinKeyword(keyword string) bool {
	for _, r := range keyword {
		if r > unicode.MaxASCII {
			return false
		}
	}
	return true
}

// containsBounded finds keyword in text. A katakana keyword only matches when
// the neighboring runes are not katakana; any other script matches anywhere.
func containsBounded(text, keyword string) bool {
	if first, _ := utf8.DecodeRuneInString(keyword); !unicode.Is(unicode.Katakana, first) {
		return strings.Contains(text, keyword)
	}
	for offset := 0; ; {
		i := strings.Index(text[offset:], keyword)
		if i < 0 {
			return false
		}
		start, end := offset+i, offset+i+len(keyword)
		before, _ := utf8.DecodeLastRuneInString(text[:start])
		after, _ := utf8.DecodeRuneInString(text[end:])
		if !unicode.Is(unicode.Katakana, before) && !unicode.Is(unicode.Katakana, after) {
			return true
		}
		_, size := utf8.DecodeRuneInString(keyword)
		offset = start + size
	}
}

// runDistanceTokens are race distances that suggest a run only when the label
// names no sport.
var runDistanceTokens = []string{"5k", "10k"}

// sportKeywordRules is ordered: earlier rules win, so "HIIT Run" reads as HIIT
// rather than run and "Fitness Gaming" is not mistaken for generic training.
// Latin keywords are whole words, so inflections are listed explicitly.
var sportKeywordRules = []struct {
	sport    string
	keywords []string
}{
	{SportFitnessGaming, []string{"fitnessgaming", "fitness gaming", "フィットネスゲーム", "健身游戏"}},
	{SportHIIT, []string{"hiit", "highintensityinterval", "high intensity interval", "高強度インターバル", "高强度间歇"}},
	{SportTraditionalStrengthTraining, []string{"strength", "筋トレ", "筋力トレーニング", "力量训练", "健身"}},
	{SportYoga, []string{"yoga", "ヨガ", "瑜伽"}},
	{SportHike, []string{"hike", "hikes", "hiking", "ハイキング", "登山", "徒步", "远足", "爬山"}},
	{SportRun, []string{"run", "runs", "running", "jog", "jogging", "treadmill", "marathon", "ラン", "ランニング", "跑步"}},
	{SportWalk, []string{"walk", "walks", "walking", "ウォーキング", "徒歩", "歩行", "步行", "散步"}},
	{SportRide, []string{"cycle", "cycling", "bike", "biking", "ride", "rides", "サイクリング", "自転車", "骑行", "自行车", "单车"}},
	{SportSwim, []string{"swim", "swimming", "スイム", "水泳", "游泳"}},
}

func buildActivityEntryIndex() map[string]int {
	index := make(map[string]int, len(activityEntries))
	for i, entry := range activityEntries {
		index[entry.CanonicalKey] = i
	}
	return index
}

func buildActivitySynonymIndex() map[string]synonymMatch {
	index := make(map[string]synonymMatch, len(activityEntries)*3)
	for i, entry := range activityEntries {
		for _, lang := range supportedLanguageOrder {
			for _, synonym := range entry.Synonyms[lang] {
				key := normalizeActivityLabel(synonym)
				if key == "" {
					continue
				}
				if _, exists := index[key]; exists {
					continue
				}
				index[key] = synonymMatch{entryIndex: i, lang: lang}
			}
		}
	}
	return index
}

func entryIndexForKey(key string) int {
	if index, ok := activityEntryIndex[key]; ok {
		return index
	}
	return activityEntryIndex[ActivityKeyWorkoutGeneric]
}

// familyVariantIndex returns the indoor or outdoor sibling of a family entry.
func familyVariantIndex(sport string, location string) (int, bool) {
	for i, entry := range activityEntries {
		if entry.SportType == sport && entry.Location == location {
			return i, true
		}
	}
	return 0, false
}

// promoteFamilyEntry upgrades a family-level match only when the workout
// carries real location evidence.
func promoteFamilyEntry(index int, ctx ActivityContext) int {
	entry := activityEntries[index]
	switch {
	case ctx.Indoor != nil && *ctx.Indoor:
		if indoor, ok := familyVariantIndex(entry.SportType, ActivityLocationIndoor); ok {
			return indoor
		}
	case (ctx.Indoor != nil && !*ctx.Indoor) || ctx.HasRoute:
		if outdoor, ok := familyVariantIndex(entry.SportType, ActivityLocationOutdoor); ok {
			return outdoor
		}
	}
	return index
}

func classificationFromEntry(index int, isSystemLabel bool, lang Language) ActivityClassification {
	entry := activityEntries[index]
	return ActivityClassification{
		CanonicalKey:   entry.CanonicalKey,
		SportType:      entry.SportType,
		IsIndoor:       entry.IsIndoor,
		CanonicalTitle: entry.CanonicalTitle,
		IsSystemLabel:  isSystemLabel,
		MatchedLang:    lang,
	}
}

// normalizeActivityLabel builds the exact-match comparison key for a label:
// trimmed, enum prefix removed, case-folded, and separator-free. Removing
// separators makes "Outdoor Run", "outdoor_run", and "Outdoor-Run" one key
// without ever matching a substring of a longer user title.
func normalizeActivityLabel(raw string) string {
	label := TrimAppleHealthActivityTypePrefix(strings.TrimSpace(raw))

	var key strings.Builder
	key.Grow(len(label))
	for _, r := range label {
		if unicode.IsSpace(r) || r == '_' || r == '-' {
			continue
		}
		key.WriteRune(unicode.ToLower(r))
	}
	return key.String()
}
