package i18n

import "strings"

// Title kinds a provider may declare for a title claim. A claim is one
// provider's statement about one way of titling a work; it is not itself the
// canonical title.
const (
	TitleKindOriginal  = "original"
	TitleKindRomanized = "romanized"
	TitleKindLocalized = "localized"
)

// editionOnlyProviders publish the title of the edition you consumed (a
// translated Chinese paperback, or a Chinese-authored book whose edition
// carries the authored title), and the provider does not tell the two apart, so
// its claim is never the work's authored title: it is always the edition's.
var editionOnlyProviders = map[string]bool{"weread": true}

// NormalizeTitleKind downgrades an "original" claim from a provider that only
// publishes edition titles. Every other claim passes through unchanged, so the
// ingest path and the stored claims both answer the same question the same way.
func NormalizeTitleKind(provider, kind string) string {
	if kind == TitleKindOriginal && editionOnlyProviders[provider] {
		return TitleKindLocalized
	}
	return kind
}

// TitleCandidate is one provider's title claim for a work.
//
// Language is the provider's declared BCP 47 tag (for example "zh-Hans"); an
// empty Language means the provider did not declare one, and script detection
// (DetectScript) is only used as an auxiliary matching heuristic - never as a
// claim about the work's original language.
type TitleCandidate struct {
	Title      string
	Language   string
	Script     string
	Region     string
	TitleKind  string
	Provider   string
	IsPrimary  bool
	Confidence *float64
}

// WorkTitleResolution is the canonical title projection for a work.
type WorkTitleResolution struct {
	PrimaryTitle     string
	OriginalTitle    string
	OriginalLanguage string
}

// ResolveWorkTitles computes canonical work titles from candidate title claims.
//
// The rules follow ADR-0012's Native First / edition-preserved split:
//
//   - Only a title_kind = "original" claim may set OriginalTitle. A localized
//     translation never overwrites the authored title, and a provider's
//     IsPrimary marker on a translation (Bangumi marks NameCN as primary) is
//     ignored for this decision.
//   - An original claim replaces the recorded OriginalTitle, because the
//     projection cannot tell an authored title from a value seeded from a
//     display title. When the caller declares an original language, only a
//     claim that agrees with it is eligible; otherwise the highest-confidence
//     claim wins, then the higher-ranked provider.
//   - PrimaryTitle is the authored title whenever it is known. Otherwise it
//     falls back to a universal English claim, then to the first claim offered,
//     and finally to the current primary title.
//   - OriginalLanguage is kept when declared, otherwise taken from the chosen
//     original claim when that claim declares one.
//
// The function is pure: it never reads or writes storage, so the same claims
// always produce the same projection.
func ResolveWorkTitles(currentPrimary, currentOriginal, declaredOriginalLang string, candidates []TitleCandidate) WorkTitleResolution {
	resolution := WorkTitleResolution{
		PrimaryTitle:     currentPrimary,
		OriginalTitle:    currentOriginal,
		OriginalLanguage: declaredOriginalLang,
	}

	// A sync that carries no usable claim is not evidence about the work, so it
	// must not rewrite titles the work already has.
	if !hasUsableClaim(candidates) {
		return resolution
	}

	if original := selectOriginalCandidate(candidates, declaredOriginalLang); original != nil {
		resolution.OriginalTitle = original.Title
		if resolution.OriginalLanguage == "" {
			resolution.OriginalLanguage = original.Language
		}
	}

	// Native First: the work's primary title is its authored title.
	if resolution.OriginalTitle != "" {
		resolution.PrimaryTitle = resolution.OriginalTitle
		return resolution
	}

	// The authored title is unknown: universal English is the documented
	// fallback, then any title the providers did offer.
	if english := englishTitleCandidate(candidates); english != "" {
		resolution.PrimaryTitle = english
		return resolution
	}
	if first := firstTitleCandidate(candidates); first != "" {
		resolution.PrimaryTitle = first
	}
	return resolution
}

// ProjectOriginalTitle projects a work's original title and language from its
// stored claims alone, starting from empty: a work with no original claim has
// no original title, and no display title can stand in for one.
func ProjectOriginalTitle(candidates []TitleCandidate) (title, language string) {
	original := selectOriginalCandidate(candidates, "")
	if original == nil {
		return "", ""
	}
	return original.Title, original.Language
}

// originalProviderRank breaks a confidence tie between original claims: the
// provider with the lower rank is the more authoritative title source.
var originalProviderRank = map[string]int{
	"anilist": 0,
	"bangumi": 1,
}

// selectOriginalCandidate picks the authored-title claim to trust.
//
// With a declared original language, only claims that agree with it are
// eligible: a declared language is authority, so a Japanese claim cannot
// displace a work declared Chinese just because its script looks more
// "original". Without a declaration, the highest-confidence claim wins, then
// the higher-ranked provider, then the provider's own primary marker.
func selectOriginalCandidate(candidates []TitleCandidate, declaredLang string) *TitleCandidate {
	var best *TitleCandidate
	for i := range candidates {
		candidate := &candidates[i]
		if candidate.Title == "" || candidate.TitleKind != TitleKindOriginal {
			continue
		}
		if declaredLang != "" && !candidateMatchesLanguage(*candidate, declaredLang) {
			continue
		}
		if best == nil || outranksOriginal(*candidate, *best) {
			best = candidate
		}
	}
	return best
}

func outranksOriginal(candidate, current TitleCandidate) bool {
	if candidateConfidence(candidate) != candidateConfidence(current) {
		return candidateConfidence(candidate) > candidateConfidence(current)
	}
	if candidateRank(candidate) != candidateRank(current) {
		return candidateRank(candidate) < candidateRank(current)
	}
	return candidate.IsPrimary && !current.IsPrimary
}

func candidateRank(candidate TitleCandidate) int {
	if rank, ok := originalProviderRank[candidate.Provider]; ok {
		return rank
	}
	return len(originalProviderRank)
}

func candidateConfidence(candidate TitleCandidate) float64 {
	if candidate.Confidence == nil {
		return 0
	}
	return *candidate.Confidence
}

// candidateMatchesLanguage checks a claim against a declared language using the
// claim's own declaration when present, and script detection only as a
// fallback for providers that omit a language tag.
func candidateMatchesLanguage(candidate TitleCandidate, declaredLang string) bool {
	if candidate.Language != "" {
		return languageMatches(candidate.Language, declaredLang)
	}
	return DetectScript(candidate.Title) == Language(primaryLanguageSubtag(declaredLang))
}

// englishTitleCandidate finds the universal English title: a declared English
// claim first, then any Latin-script title (a provider may leave a romanized or
// English title untagged).
func englishTitleCandidate(candidates []TitleCandidate) string {
	for _, candidate := range candidates {
		if candidate.Title != "" && languageMatches(candidate.Language, string(LangEN)) {
			return candidate.Title
		}
	}
	for _, candidate := range candidates {
		if candidate.Title != "" && DetectScript(candidate.Title) == LangEN {
			return candidate.Title
		}
	}
	return ""
}

func firstTitleCandidate(candidates []TitleCandidate) string {
	for _, candidate := range candidates {
		if candidate.Title != "" {
			return candidate.Title
		}
	}
	return ""
}

func hasUsableClaim(candidates []TitleCandidate) bool {
	return firstTitleCandidate(candidates) != ""
}

// languageMatches compares BCP 47 tags by primary subtag, so "zh" and "zh-Hans"
// agree while "ja" never matches "zh".
func languageMatches(a, b string) bool {
	primary := primaryLanguageSubtag(a)
	return primary != "" && primary == primaryLanguageSubtag(b)
}

func primaryLanguageSubtag(tag string) string {
	normalized := strings.ToLower(strings.TrimSpace(tag))
	if index := strings.IndexAny(normalized, "-_"); index >= 0 {
		normalized = normalized[:index]
	}
	return normalized
}
