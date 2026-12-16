package daily

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestCursorRoundTrip(t *testing.T) {
	want := Cursor{
		Day: time.Date(2024, time.January, 2, 0, 0, 0, 0, time.UTC),
		ID:  uuid.MustParse("018cc251-7b2e-7d52-9b0d-6bd6f2c9c9e4"),
	}

	got, err := DecodeCursor(EncodeCursor(want))
	if err != nil {
		t.Fatalf("DecodeCursor returned error: %v", err)
	}
	if !got.Day.Equal(want.Day) || got.ID != want.ID {
		t.Fatalf("cursor = %+v, want %+v", got, want)
	}
}

func TestDecodeCursorRejectsMalformedValue(t *testing.T) {
	for _, value := range []string{"", "not-base64", "MjAyNC0wMS0wMg==", "MjAyNC0wMS0wMnxibnVsbA"} {
		if _, err := DecodeCursor(value); err == nil {
			t.Errorf("DecodeCursor(%q) returned nil error", value)
		}
	}
}

func floatPtr(v float64) *float64 { return &v }

func TestMergeAggregateRowsCombinesRingMetricAndDayBuckets(t *testing.T) {
	jan := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	feb := time.Date(2026, time.February, 1, 0, 0, 0, 0, time.UTC)

	got := mergeAggregateRows(
		[]ringAggregateRow{{Period: jan, MoveAvg: floatPtr(500), ExerciseAvg: floatPtr(30), StandAvg: floatPtr(10), MoveGoalDays: 2, MoveClosed: 1}},
		[]metricAggregateRow{
			{Period: jan, Metric: "steps", Unit: "count", Avg: 9000, ObservedDays: 2},
			{Period: feb, Metric: "resting_hr", Unit: "count/min", Avg: 54, ObservedDays: 1},
		},
		[]dayAggregateRow{{Period: jan, Days: 2}, {Period: feb, Days: 1}},
	)

	if len(got) != 2 || !got[0].Period.Equal(jan) || !got[1].Period.Equal(feb) {
		t.Fatalf("buckets = %#v, want chronological January and February buckets", got)
	}
	if got[0].Days != 2 || got[0].MoveKcalAvg == nil || *got[0].MoveKcalAvg != 500 || got[0].MoveClosedPct == nil || *got[0].MoveClosedPct != 50 || len(got[0].Metrics) != 1 || got[0].Metrics[0].Metric != "steps" || got[0].Metrics[0].ObservedDays != 2 {
		t.Fatalf("January bucket = %#v", got[0])
	}
	if got[1].Days != 1 || got[1].MoveKcalAvg != nil || len(got[1].Metrics) != 1 || got[1].Metrics[0].Value != 54 {
		t.Fatalf("February bucket = %#v, want nil ring averages beside its metric", got[1])
	}
}

// Closure is a share of the days that actually carry a Move goal: a day
// without a goal (an HAE-only row, or nothing recorded before it) is absent
// from the denominator, so adding such days to a bucket must not dilute the
// percentage, and a bucket with no goal-bearing day at all reports nil rather
// than a fabricated 0% or 100%.
func TestMergeAggregateRowsClosureCountsOnlyGoalBearingDays(t *testing.T) {
	jan := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	got := mergeAggregateRows(
		[]ringAggregateRow{{Period: jan, MoveAvg: floatPtr(400), MoveGoalDays: 1, MoveClosed: 1}},
		nil,
		[]dayAggregateRow{{Period: jan, Days: 2}},
	)
	if len(got) != 1 || got[0].MoveClosedPct == nil || *got[0].MoveClosedPct != 100 {
		t.Fatalf("closure = %#v, want 100: the goal-less second day is not in the denominator", got)
	}

	goalLess := mergeAggregateRows(
		[]ringAggregateRow{{Period: jan, MoveGoalDays: 0, MoveClosed: 0}},
		nil,
		nil,
	)
	if len(goalLess) != 1 || goalLess[0].MoveClosedPct != nil {
		t.Fatalf("closure = %#v, want nil when no day carries a Move goal", goalLess)
	}
}

// A real 0 average is an observed value; a period with no summary rows has
// missing data. The bucket must keep the two apart.
func TestMergeAggregateRowsKeepsRealZeroAverages(t *testing.T) {
	jan := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)

	got := mergeAggregateRows(
		[]ringAggregateRow{{Period: jan, MoveAvg: floatPtr(0), ExerciseAvg: floatPtr(0), StandAvg: floatPtr(0), MoveGoalDays: 1, MoveClosed: 0}},
		nil,
		nil,
	)
	if len(got) != 1 || got[0].MoveKcalAvg == nil || *got[0].MoveKcalAvg != 0 || got[0].ExerciseMinAvg == nil || got[0].StandHoursAvg == nil {
		t.Fatalf("bucket = %#v, want observed zero averages, not nil", got[0])
	}
}

func TestMergeAggregateRowsKeepsMetricUnitsSeparate(t *testing.T) {
	jan := time.Date(2026, time.January, 1, 0, 0, 0, 0, time.UTC)
	got := mergeAggregateRows(nil, []metricAggregateRow{
		{Period: jan, Metric: "distance", Unit: "km", Avg: 4, ObservedDays: 2},
		{Period: jan, Metric: "distance", Unit: "m", Avg: 4000, ObservedDays: 1},
	}, nil)

	if len(got) != 1 || len(got[0].Metrics) != 2 {
		t.Fatalf("metrics = %#v, want two unit-specific entries", got)
	}
	if got[0].Metrics[0].Unit != "km" || got[0].Metrics[1].Unit != "m" {
		t.Fatalf("metrics = %#v, want deterministic metric/unit order", got[0].Metrics)
	}
}
