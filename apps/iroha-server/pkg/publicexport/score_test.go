package publicexport

import (
	"testing"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
)

func intPtr(value int) *int { return &value }

// TestScoreDistributionFillsEveryFamilyAndScope pins the shape slice 28 builds
// against: every published family answers every scope the archive offers, with
// ten buckets, even when it holds no rated record at all. An absent key would
// make a family that simply has nothing look like one the projection forgot.
func TestScoreDistributionFillsEveryFamilyAndScope(t *testing.T) {
	buckets, unrated := ScoreDistribution(nil, []int{2026, 2025})
	for _, family := range media.PublicFamilyNames() {
		for _, scope := range []string{"all", "2026", "2025"} {
			counts, ok := buckets[family][scope]
			if !ok {
				t.Fatalf("score_buckets.%s.%s is missing", family, scope)
			}
			if len(counts) != media.ScoreBucketCount {
				t.Fatalf("score_buckets.%s.%s holds %d buckets, want %d", family, scope, len(counts), media.ScoreBucketCount)
			}
			for index, count := range counts {
				if count != 0 {
					t.Fatalf("score_buckets.%s.%s[%d] = %d, want 0", family, scope, index, count)
				}
			}
			if count, ok := unrated[family][scope]; !ok || count != 0 {
				t.Fatalf("score_unrated.%s.%s = %d (present %v), want 0", family, scope, count, ok)
			}
		}
	}
}

// TestScoreDistributionFilesCountsByBucketAndScope proves a bucket row lands in
// the bucket, year and family it names, that the no-rating rows go to the
// unrated count instead of a bucket, and that the all scope is its own total
// rather than a sum the assembly invents.
func TestScoreDistributionFilesCountsByBucketAndScope(t *testing.T) {
	year := 2026
	buckets, unrated := ScoreDistribution([]media.MediaScoreCount{
		{Family: "anime", Year: &year, Bucket: intPtr(9), Count: 2},
		{Family: "anime", Year: &year, Bucket: intPtr(0), Count: 1},
		{Family: "anime", Year: nil, Bucket: intPtr(9), Count: 4},
		{Family: "anime", Year: nil, Bucket: intPtr(0), Count: 3},
		{Family: "anime", Year: &year, Bucket: nil, Count: 5},
		{Family: "anime", Year: nil, Bucket: nil, Count: 7},
		// A stored media type outside every published family is not published,
		// so it must not appear as a family of its own.
		{Family: "music", Year: nil, Bucket: intPtr(9), Count: 2},
	}, []int{2026})

	if _, ok := buckets["music"]; ok {
		t.Fatal("score_buckets published a family no part serves")
	}
	if got := buckets["anime"]["2026"][9]; got != 2 {
		t.Errorf("score_buckets.anime.2026[9] = %d, want 2", got)
	}
	if got := buckets["anime"]["2026"][0]; got != 1 {
		t.Errorf("score_buckets.anime.2026[0] = %d, want 1", got)
	}
	if got := buckets["anime"]["all"][9]; got != 4 {
		t.Errorf("score_buckets.anime.all[9] = %d, want 4", got)
	}
	if got := buckets["anime"]["all"][0]; got != 3 {
		t.Errorf("score_buckets.anime.all[0] = %d, want 3", got)
	}
	if got := unrated["anime"]["2026"]; got != 5 {
		t.Errorf("score_unrated.anime.2026 = %d, want 5", got)
	}
	if got := unrated["anime"]["all"]; got != 7 {
		t.Errorf("score_unrated.anime.all = %d, want 7", got)
	}
	if got := buckets["anime"]["all"][1]; got != 0 {
		t.Errorf("score_buckets.anime.all[1] = %d, want 0", got)
	}
}

// TestScoreDistributionKeepsAYearTheIndexMisses proves no count is dropped when
// the year index and the bucket rows disagree: the archive would rather show an
// extra key than hide a year it holds titles in.
func TestScoreDistributionKeepsAYearTheIndexMisses(t *testing.T) {
	year := 2019
	buckets, unrated := ScoreDistribution([]media.MediaScoreCount{
		{Family: "books", Year: &year, Bucket: intPtr(7), Count: 1},
	}, []int{2026})
	if got := buckets["books"]["2019"][7]; got != 1 {
		t.Fatalf("score_buckets.books.2019[7] = %d, want 1", got)
	}
	if got, ok := unrated["books"]["2019"]; !ok || got != 0 {
		t.Fatalf("score_unrated.books.2019 = %d (present %v), want 0", got, ok)
	}
}

// validMeta is a minimal meta part that passes every published invariant, so a
// test can break exactly one thing and see the validator reject it.
func validMeta() Meta {
	buckets, unrated := ScoreDistribution(nil, []int{2026})
	return Meta{ScoreBuckets: buckets, ScoreUnrated: unrated}
}

func TestValidateMeta_OK(t *testing.T) {
	if err := ValidateMeta(validMeta()); err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
}

// TestValidateMetaRejectsNegativeUndatedCount keeps the pre-existing gate.
func TestValidateMetaRejectsNegativeUndatedCount(t *testing.T) {
	meta := validMeta()
	meta.Undated.Anime = -1
	if err := ValidateMeta(meta); err == nil {
		t.Fatal("expected error for a negative undated count")
	}
}

func TestValidateMetaRejectsShortBucketArray(t *testing.T) {
	meta := validMeta()
	meta.ScoreBuckets["anime"]["all"] = meta.ScoreBuckets["anime"]["all"][:9]
	if err := ValidateMeta(meta); err == nil {
		t.Fatal("expected error for a bucket array that is not ten entries long")
	}
}

func TestValidateMetaRejectsMissingFamily(t *testing.T) {
	meta := validMeta()
	delete(meta.ScoreBuckets, "manga")
	if err := ValidateMeta(meta); err == nil {
		t.Fatal("expected error for a family with no published buckets")
	}
}

func TestValidateMetaRejectsMissingUnratedScope(t *testing.T) {
	meta := validMeta()
	delete(meta.ScoreUnrated["games"], "all")
	if err := ValidateMeta(meta); err == nil {
		t.Fatal("expected error for a bucket scope with no unrated count")
	}
}

func TestValidateMetaRejectsNegativeBucketCount(t *testing.T) {
	meta := validMeta()
	meta.ScoreBuckets["books"]["all"][3] = -1
	if err := ValidateMeta(meta); err == nil {
		t.Fatal("expected error for a negative bucket count")
	}
}

// TestRejectPrivateEntryKeysRejectsAPerEntryScore proves the regression guard
// catches the fields a sanitizer would most plausibly regrow. It runs on the
// declared type, so an empty or omitted value cannot slip past it.
func TestRejectPrivateEntryKeysRejectsAPerEntryScore(t *testing.T) {
	scored := struct {
		ID    string  `json:"id"`
		Score float64 `json:"score"`
	}{}
	rated := struct {
		ID     string  `json:"id"`
		Rating float64 `json:"rating,omitempty"`
	}{}
	scaled := struct {
		ID    string   `json:"id"`
		Scale *float64 `json:"rating_scale"`
	}{}
	for name, entry := range map[string]any{"score": scored, "rating": rated, "rating_scale": scaled} {
		if err := rejectPrivateEntryKeys(entry); err == nil {
			t.Errorf("an entry carrying %q was accepted", name)
		}
	}
	if err := rejectPrivateEntryKeys(MediaEntry{ID: "media_01", Title: "A"}); err != nil {
		t.Fatalf("a published entry was rejected: %v", err)
	}
}
