package publicexport

import (
	"fmt"
	"reflect"
	"strconv"
	"strings"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
)

// ScoreBuckets is the published score distribution: family, then scope ("all"
// or a calendar year), then the count in each of media.ScoreBucketCount
// buckets. It is the only score data the public projection carries, and it is
// aggregate by construction — there is no per-title value to leak.
type ScoreBuckets map[string]map[string][]int

// ScoreUnrated is how many public records of one family and scope carry no
// rating. It sits beside ScoreBuckets so a reader can pair them without asking
// for anything else: a scope's buckets plus its unrated count are that scope's
// part rows.
type ScoreUnrated map[string]map[string]int

// ScoreDistribution assembles the published score buckets from the media
// service's counts. years is the archive's year index: every family answers
// every year it offers, with ten zeros where it holds no rated record, and a
// bucket row for a year the index does not list is kept rather than dropped,
// because an index that disagrees with the counts must not hide the counts.
func ScoreDistribution(counts []media.MediaScoreCount, years []int) (ScoreBuckets, ScoreUnrated) {
	families := media.PublicFamilyNames()
	buckets := make(ScoreBuckets, len(families))
	unrated := make(ScoreUnrated, len(families))
	for _, family := range families {
		buckets[family] = map[string][]int{}
		unrated[family] = map[string]int{}
	}
	// ensure gives a family and scope the zero bucket array and unrated count a
	// consumer indexes into without a presence check.
	ensure := func(family, scope string) {
		if _, ok := buckets[family][scope]; !ok {
			buckets[family][scope] = make([]int, media.ScoreBucketCount)
			unrated[family][scope] = 0
		}
	}
	for _, family := range families {
		ensure(family, media.ScoreScopeAll)
		for _, year := range years {
			ensure(family, strconv.Itoa(year))
		}
	}
	for _, count := range counts {
		if _, ok := buckets[count.Family]; !ok {
			// A stored media type outside every published family is served by
			// no part, so no bucket may claim it either.
			continue
		}
		scope := media.ScoreScopeAll
		if count.Year != nil {
			scope = strconv.Itoa(*count.Year)
		}
		ensure(count.Family, scope)
		if count.Bucket == nil {
			unrated[count.Family][scope] += count.Count
			continue
		}
		if *count.Bucket < 0 || *count.Bucket >= media.ScoreBucketCount {
			continue
		}
		buckets[count.Family][scope][*count.Bucket] += count.Count
	}
	return buckets, unrated
}

// privateEntryKeys are the field names a per-entry public record must never
// carry. Aggregate score buckets are the only published score data, so a score,
// rating or rating scale on one entry means a sanitizer stopped being one.
var privateEntryKeys = []string{"score", "rating", "rating_scale"}

// rejectPrivateEntryKeys fails when an entry type declares one of
// privateEntryKeys. It reads the declared JSON tags rather than an encoded
// value, so a field added with an empty value (omitempty) cannot slip through
// the one check that exists to catch it.
func rejectPrivateEntryKeys(entry any) error {
	fields := reflect.TypeOf(entry)
	for fields.Kind() == reflect.Pointer {
		fields = fields.Elem()
	}
	if fields.Kind() != reflect.Struct {
		return nil
	}
	for index := 0; index < fields.NumField(); index++ {
		tag := strings.Split(fields.Field(index).Tag.Get("json"), ",")[0]
		for _, key := range privateEntryKeys {
			if tag == key {
				return fmt.Errorf("%s is never published per entry; only the aggregate score buckets are", key)
			}
		}
	}
	return nil
}
