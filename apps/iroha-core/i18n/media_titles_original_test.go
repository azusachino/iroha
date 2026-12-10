package i18n

import "testing"

// ProjectOriginalTitle is the projection the work row is rebuilt from: it must
// depend on the stored claims alone, so a work with no original claim has no
// original title and no caller can smuggle a display title in.
func TestProjectOriginalTitle(t *testing.T) {
	tests := []struct {
		name         string
		candidates   []TitleCandidate
		wantTitle    string
		wantLanguage string
	}{
		{
			name: "anilist original beats bangumi original",
			candidates: []TitleCandidate{
				{Title: "薬屋のひとりごと 第2期 (bangumi)", TitleKind: TitleKindOriginal, Provider: "bangumi", IsPrimary: true},
				{Title: "薬屋のひとりごと 第2期", TitleKind: TitleKindOriginal, Provider: "anilist"},
			},
			wantTitle: "薬屋のひとりごと 第2期",
		},
		{
			name: "romanized and localized never become the original",
			candidates: []TitleCandidate{
				{Title: "Kusuriya no Hitorigoto", TitleKind: TitleKindRomanized, Provider: "anilist"},
				{Title: "The Apothecary Diaries Season 2", Language: "en", TitleKind: TitleKindLocalized, Provider: "anilist", IsPrimary: true},
			},
			wantTitle: "",
		},
		{
			name: "a weread chinese edition title is not an original",
			candidates: []TitleCandidate{
				{Title: "挪威的森林", Language: "zh", TitleKind: TitleKindLocalized, Provider: "weread", IsPrimary: true},
			},
			wantTitle: "",
		},
		{
			name: "the winning original claim also declares the original language",
			candidates: []TitleCandidate{
				{Title: "映画けいおん！", Language: "ja", TitleKind: TitleKindOriginal, Provider: "anilist"},
			},
			wantTitle:    "映画けいおん！",
			wantLanguage: "ja",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			title, language := ProjectOriginalTitle(test.candidates)
			if title != test.wantTitle {
				t.Fatalf("original title = %q, want %q", title, test.wantTitle)
			}
			if language != test.wantLanguage {
				t.Fatalf("original language = %q, want %q", language, test.wantLanguage)
			}
		})
	}
}

// A work seeded from its display title must be corrected by the first real
// original claim: the projection cannot tell a seeded value from an authored
// one, so an existing original may never outrank the evidence.
func TestResolveWorkTitlesReplacesASeededOriginal(t *testing.T) {
	resolution := ResolveWorkTitles(
		"药屋少女的呢喃 第二季",
		"药屋少女的呢喃 第二季",
		"",
		[]TitleCandidate{
			{Title: "薬屋のひとりごと 第2期", Language: "ja", TitleKind: TitleKindOriginal, Provider: "anilist"},
			{Title: "The Apothecary Diaries Season 2", Language: "en", TitleKind: TitleKindLocalized, Provider: "anilist", IsPrimary: true},
		},
	)
	if resolution.OriginalTitle != "薬屋のひとりごと 第2期" {
		t.Fatalf("original title = %q, want the anilist native title", resolution.OriginalTitle)
	}
	if resolution.OriginalLanguage != "ja" {
		t.Fatalf("original language = %q, want ja", resolution.OriginalLanguage)
	}
}

func TestNormalizeTitleKind(t *testing.T) {
	tests := []struct {
		name     string
		provider string
		kind     string
		want     string
	}{
		{"a weread edition title can never be an original", "weread", TitleKindOriginal, TitleKindLocalized},
		{"a weread localized claim stays localized", "weread", TitleKindLocalized, TitleKindLocalized},
		{"an anilist native title stays an original", "anilist", TitleKindOriginal, TitleKindOriginal},
		{"a provider with no edition rule passes through", "hardcover", TitleKindOriginal, TitleKindOriginal},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := NormalizeTitleKind(test.provider, test.kind); got != test.want {
				t.Fatalf("NormalizeTitleKind(%q, %q) = %q, want %q", test.provider, test.kind, got, test.want)
			}
		})
	}
}

// A Chinese-authored book read on WeRead records its authored title only as the
// edition title, and the provider never says whether the edition is authored or
// translated, so an unmatched book projects no original title at all. That is
// the shipped rule (ADR-0012, 2026-12-10 amendment), and a catalog original is
// what puts one back.
func TestProjectOriginalTitleLeavesAnUnmatchedWereadBookEmpty(t *testing.T) {
	edition := TitleCandidate{
		Title: "三体", Language: "zh", TitleKind: NormalizeTitleKind("weread", TitleKindOriginal),
		Provider: "weread", IsPrimary: true,
	}
	if title, language := ProjectOriginalTitle([]TitleCandidate{edition}); title != "" || language != "" {
		t.Fatalf("original = %q/%q, want empty for a book with only a WeRead edition title", title, language)
	}

	candidates := []TitleCandidate{
		edition,
		{Title: "The Three-Body Problem", TitleKind: TitleKindOriginal, Provider: "hardcover"},
	}
	if title, _ := ProjectOriginalTitle(candidates); title != "The Three-Body Problem" {
		t.Fatalf("original title = %q, want the catalog's original title once matched", title)
	}
}
