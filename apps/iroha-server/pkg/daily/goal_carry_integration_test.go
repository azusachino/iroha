//go:build integration

package daily

import (
	"testing"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// TestListCarriesTheLastRecordedRingGoalForward pins the ring-goal projection:
// Apple ring goals are a persistent setting, so a day with no goal of its own
// reads against the latest goal recorded before it -- and says so, because a
// carried value is an inference next to recorded evidence. A day before the
// first recorded goal stays empty instead of borrowing a future goal.
func TestListCarriesTheLastRecordedRingGoalForward(t *testing.T) {
	db := openDailyIntegrationDB(t)
	rawID := seedGoalRawFile(t, db)

	type seededDay struct {
		day       time.Time
		moveKcal  float64
		exercise  float64
		stand     float64
		moveGoal  float64
		exercGoal float64
		standGoal float64
	}
	days := []seededDay{
		// Before any recorded goal: nothing to carry.
		{day: mustCalendarDay(t, "2097-03-01"), moveKcal: 120, exercise: 5, stand: 3},
		{day: mustCalendarDay(t, "2097-03-02"), moveKcal: 130, exercise: 6, stand: 4},
		// The first recorded goal.
		{day: mustCalendarDay(t, "2097-03-03"), moveKcal: 350, exercise: 30, stand: 10, moveGoal: 300, exercGoal: 30, standGoal: 10},
		// Later days only observe activity: their own goal columns are 0.
		{day: mustCalendarDay(t, "2097-03-04"), moveKcal: 200, exercise: 12, stand: 8},
		{day: mustCalendarDay(t, "2097-03-05"), moveKcal: 250, exercise: 18, stand: 9},
		// A newer recorded goal replaces the carried one from its own day on.
		{day: mustCalendarDay(t, "2097-03-06"), moveKcal: 420, exercise: 40, stand: 12, moveGoal: 400, exercGoal: 40, standGoal: 12},
		{day: mustCalendarDay(t, "2097-03-07"), moveKcal: 420, exercise: 41, stand: 12},
	}
	for _, day := range days {
		row := models.DailySummary{
			ID: uuid.New(), Day: day.day,
			MoveKcal: day.moveKcal, ExerciseMin: day.exercise, StandHours: day.stand,
			MoveGoalKcal: day.moveGoal, ExerciseGoalMin: day.exercGoal, StandGoalHours: day.standGoal,
			Source: "test", FirstRawFileID: rawID, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
		}
		seedDailySummary(t, db, row)
	}

	page, err := NewService(db).List(ListFilters{
		From: calendarDayPtr(mustCalendarDay(t, "2097-03-01")),
		To:   calendarDayPtr(mustCalendarDay(t, "2097-03-08")),
	})
	if err != nil {
		t.Fatalf("list daily: %v", err)
	}
	if len(page.Items) != len(days) {
		t.Fatalf("listed %d days, want %d", len(page.Items), len(days))
	}

	want := []struct {
		day      string
		source   GoalSource
		move     float64
		asOf     string
		baseline float64
	}{
		{day: "2097-03-01", source: GoalSourceNone, move: 0},
		// One day of history and still no goal: a median of one value, which
		// is a weaker reference but an honest one.
		{day: "2097-03-02", source: GoalSourceBaseline, move: 0, baseline: 120},
		{day: "2097-03-03", source: GoalSourceRecorded, move: 300},
		{day: "2097-03-04", source: GoalSourceCarried, move: 300, asOf: "2097-03-03"},
		{day: "2097-03-05", source: GoalSourceCarried, move: 300, asOf: "2097-03-03"},
		{day: "2097-03-06", source: GoalSourceRecorded, move: 400},
		{day: "2097-03-07", source: GoalSourceCarried, move: 400, asOf: "2097-03-06"},
	}
	// List returns newest first.
	for index, row := range page.Items {
		expectation := want[len(want)-1-index]
		gotDay := row.Day.Format("2006-01-02")
		if gotDay != expectation.day {
			t.Fatalf("row %d day = %q, want %q", index, gotDay, expectation.day)
		}
		goals := row.RingGoals()
		if goals.Move.Source != expectation.source || goals.Move.Value != expectation.move {
			t.Fatalf("%s move goal = %+v, want source %q value %v", gotDay, goals.Move, expectation.source, expectation.move)
		}
		assertGoalAsOf(t, gotDay+" move", goals.Move.AsOf, expectation.asOf)
		if expectation.baseline == 0 {
			if goals.Move.Baseline != nil {
				t.Fatalf("%s baseline = %v, want none for source %q", gotDay, *goals.Move.Baseline, expectation.source)
			}
		} else if goals.Move.Baseline == nil || *goals.Move.Baseline != expectation.baseline {
			t.Fatalf("%s baseline = %v, want %v", gotDay, goals.Move.Baseline, expectation.baseline)
		}
		// Every ring follows the same rule, so a mixed row cannot pass by luck.
		if goals.Exercise.Source != expectation.source || goals.Stand.Source != expectation.source {
			t.Fatalf("%s exercise/stand sources = %q/%q, want %q", gotDay, goals.Exercise.Source, goals.Stand.Source, expectation.source)
		}
		assertGoalAsOf(t, gotDay+" exercise", goals.Exercise.AsOf, expectation.asOf)
		assertGoalAsOf(t, gotDay+" stand", goals.Stand.AsOf, expectation.asOf)
	}

	// The carried goal comes from the same rule the closed-ring count uses, so
	// Patterns cannot disagree with Today: 03-03 (own goal), 03-06 (own goal)
	// and 03-07 (carried 400 against 420) are closed; 03-04 and 03-05 (200 and
	// 250 against the carried 300) are not. Only the five goal-bearing days
	// enter the denominator: 03-01 and 03-02 recorded no goal and nothing to
	// carry, so they are not failed days and must not dilute the share.
	buckets, err := NewService(db).Aggregates(AggregateFilters{
		From:        calendarDayPtr(mustCalendarDay(t, "2097-03-01")),
		To:          calendarDayPtr(mustCalendarDay(t, "2097-04-01")),
		Granularity: "month",
	})
	if err != nil {
		t.Fatalf("aggregate daily: %v", err)
	}
	if len(buckets) != 1 {
		t.Fatalf("aggregate buckets = %+v, want one month", buckets)
	}
	if buckets[0].Days != len(days) {
		t.Fatalf("aggregate days = %d, want %d", buckets[0].Days, len(days))
	}
	wantClosedPct := float64(3) / float64(5) * 100
	if buckets[0].MoveClosedPct == nil || *buckets[0].MoveClosedPct != wantClosedPct {
		t.Fatalf("move closed pct = %v, want %v (3 of the 5 goal-bearing rings closed against the effective goal)", buckets[0].MoveClosedPct, wantClosedPct)
	}
}

// TestListFallsBackToTheTrailingMedianWhenNoGoalWasEverRecorded covers the
// addendum: a day with no goal recorded before it is not a failure, it is a
// value compared against the ring's own four-week median -- labeled as a
// baseline, and never counted as a closed ring, because a median is not a goal.
func TestListFallsBackToTheTrailingMedianWhenNoGoalWasEverRecorded(t *testing.T) {
	db := openDailyIntegrationDB(t)
	rawID := seedGoalRawFile(t, db)

	// Four full weeks of history: move 100..127, exercise 10..37, stand 8.
	windowStart := mustCalendarDay(t, "2096-01-01")
	for offset := 0; offset < baselineWindowDays; offset++ {
		day := windowStart.AddDate(0, 0, offset)
		seedDailySummary(t, db, models.DailySummary{
			ID: uuid.New(), Day: day,
			MoveKcal: float64(100 + offset), ExerciseMin: float64(10 + offset), StandHours: 8,
			Source: "test", FirstRawFileID: rawID, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
		})
	}
	// The goal-less day, one past the window so the median covers exactly the
	// 28 seeded days: medians of two middle values are 113.5, 23.5 and 8.
	goalLess := mustCalendarDay(t, "2096-01-29")
	seedDailySummary(t, db, models.DailySummary{
		ID: uuid.New(), Day: goalLess,
		MoveKcal: 150, ExerciseMin: 30, StandHours: 9,
		Source: "test", FirstRawFileID: rawID, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})
	// A day with neither a goal nor any trailing history.
	historyless := mustCalendarDay(t, "2095-06-01")
	seedDailySummary(t, db, models.DailySummary{
		ID: uuid.New(), Day: historyless,
		MoveKcal: 90, ExerciseMin: 4, StandHours: 2,
		Source: "test", FirstRawFileID: rawID, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})

	page, err := NewService(db).List(ListFilters{
		From: calendarDayPtr(historyless),
		To:   calendarDayPtr(mustCalendarDay(t, "2096-02-01")),
	})
	if err != nil {
		t.Fatalf("list daily: %v", err)
	}
	byDay := map[string]Row{}
	for _, row := range page.Items {
		byDay[row.Day.Format("2006-01-02")] = row
	}

	baselineDay, ok := byDay["2096-01-29"]
	if !ok {
		t.Fatalf("no row for the goal-less day: %+v", page.Items)
	}
	goals := baselineDay.RingGoals()
	for _, want := range []struct {
		name     string
		goal     RingGoal
		baseline float64
	}{
		{name: "move", goal: goals.Move, baseline: 113.5},
		{name: "exercise", goal: goals.Exercise, baseline: 23.5},
		{name: "stand", goal: goals.Stand, baseline: 8},
	} {
		if want.goal.Source != GoalSourceBaseline {
			t.Fatalf("%s source = %q, want %q", want.name, want.goal.Source, GoalSourceBaseline)
		}
		if want.goal.Value != 0 {
			t.Fatalf("%s effective goal = %v, want 0 (a baseline is not a goal)", want.name, want.goal.Value)
		}
		if want.goal.AsOf != nil {
			t.Fatalf("%s as-of = %s, want none (a baseline was not recorded as a goal)", want.name, want.goal.AsOf.Format("2006-01-02"))
		}
		if want.goal.Baseline == nil || *want.goal.Baseline != want.baseline {
			t.Fatalf("%s baseline = %v, want %v", want.name, want.goal.Baseline, want.baseline)
		}
	}

	withoutHistory := byDay["2095-06-01"].RingGoals()
	if withoutHistory.Move.Source != GoalSourceNone || withoutHistory.Move.Baseline != nil {
		t.Fatalf("history-less move goal = %+v, want source %q and no baseline", withoutHistory.Move, GoalSourceNone)
	}

	// A baseline never closes a ring: none of January's 29 observed days count
	// as closed, although every move value exceeds the median. And because no
	// day carries a recorded goal, the share is nil -- missing, not 0%.
	buckets, err := NewService(db).Aggregates(AggregateFilters{
		From:        calendarDayPtr(windowStart),
		To:          calendarDayPtr(mustCalendarDay(t, "2096-02-01")),
		Granularity: "month",
	})
	if err != nil {
		t.Fatalf("aggregate daily: %v", err)
	}
	if len(buckets) != 1 {
		t.Fatalf("aggregate buckets = %+v, want one month", buckets)
	}
	if buckets[0].MoveClosedPct != nil {
		t.Fatalf("move closed pct = %v, want nil: a 28-day median is not a goal, and no day carries one", buckets[0].MoveClosedPct)
	}
}

// TestAggregatesIgnoresGoalLessDaysInClosureDenominator pins the slice-72
// fix end to end against real SQL: tb_daily_summaries also holds HAE-only
// days whose rings the source never sent (zero values, zero goals). A day
// with no effective goal at all stays out of the closure denominator, so
// adding it must not dilute the share, and a period with no goal-bearing
// day at all reports a nil share, not 0%. A goal-less HAE-only day that
// follows a recorded goal is a different thing: it carries that goal -- the
// same value the day view draws it against -- so it joins the denominator.
func TestAggregatesIgnoresGoalLessDaysInClosureDenominator(t *testing.T) {
	db := openDailyIntegrationDB(t)
	rawID := seedGoalRawFile(t, db)

	// Phase A: an HAE-only day with no goal recorded anywhere before it. No
	// effective goal, so no closure share at all -- nil, not 0%.
	haeOnly := mustCalendarDay(t, "2097-05-04")
	seedDailySummary(t, db, models.DailySummary{
		ID: uuid.New(), Day: haeOnly,
		Source: "test", FirstRawFileID: rawID, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})
	month := AggregateFilters{
		From:        calendarDayPtr(mustCalendarDay(t, "2097-05-01")),
		To:          calendarDayPtr(mustCalendarDay(t, "2097-06-01")),
		Granularity: "month",
	}
	first, err := NewService(db).Aggregates(month)
	if err != nil {
		t.Fatalf("aggregate the goal-less month: %v", err)
	}
	if len(first) != 1 || first[0].Days != 1 || first[0].MoveClosedPct != nil {
		t.Fatalf("bucket = %+v, want one day with nil closure", first)
	}
	if first[0].MoveKcalAvg == nil || *first[0].MoveKcalAvg != 0 {
		t.Fatalf("move average = %v, want the observed zero the row stores", first[0].MoveKcalAvg)
	}

	// Phase B: a goal-bearing closed day joins the month. The goal-less day
	// is not a failed day: the denominator is the one goal-bearing day, and
	// the share holds at 100% instead of the old count(*) dilution to 50%.
	ringed := mustCalendarDay(t, "2097-05-10")
	seedDailySummary(t, db, models.DailySummary{
		ID: uuid.New(), Day: ringed,
		MoveKcal: 500, MoveGoalKcal: 300, ExerciseMin: 30, StandHours: 10,
		Source: "test", FirstRawFileID: rawID, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})
	second, err := NewService(db).Aggregates(month)
	if err != nil {
		t.Fatalf("aggregate with the goal-bearing day: %v", err)
	}
	if len(second) != 1 || second[0].Days != 2 || second[0].MoveClosedPct == nil || *second[0].MoveClosedPct != 100 {
		t.Fatalf("closure = %+v, want 100: the goal-less day must not dilute the share", second)
	}
	// The average reads every stored canonical value, including the HAE-only
	// day's zero (tb_daily_summaries keeps ring values NOT NULL); only closure
	// is goal-scoped. If average semantics change, this assertion changes
	// with them deliberately.
	if second[0].MoveKcalAvg == nil || *second[0].MoveKcalAvg != 250 {
		t.Fatalf("move average = %v, want 250: the average still reads every stored value", second[0].MoveKcalAvg)
	}

	// Phase C: another HAE-only day, this one after the goal day. It carries
	// the recorded 300 -- the same value the day view judges it against (0
	// kcal, not closed) -- so it joins the denominator and the share reads
	// 1 of 2 = 50%. That is consistency with the day view, not dilution.
	carried := mustCalendarDay(t, "2097-05-11")
	seedDailySummary(t, db, models.DailySummary{
		ID: uuid.New(), Day: carried,
		Source: "test", FirstRawFileID: rawID, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	})
	third, err := NewService(db).Aggregates(month)
	if err != nil {
		t.Fatalf("aggregate with the carried day: %v", err)
	}
	if len(third) != 1 || third[0].Days != 3 || third[0].MoveClosedPct == nil || *third[0].MoveClosedPct != 50 {
		t.Fatalf("closure = %+v, want 50: the carried goal joins the denominator like the day view", third)
	}
}

func TestGoalSourceClassifiesRecordedCarriedAndMissing(t *testing.T) {
	day := mustCalendarDay(t, "2097-03-07")
	earlier := mustCalendarDay(t, "2097-03-03")
	later := mustCalendarDay(t, "2097-03-09")

	if got := classifyGoalSource(day, nil); got != GoalSourceNone {
		t.Fatalf("no as-of day = %q, want %q", got, GoalSourceNone)
	}
	if got := classifyGoalSource(day, &day); got != GoalSourceRecorded {
		t.Fatalf("as-of on the day = %q, want %q", got, GoalSourceRecorded)
	}
	if got := classifyGoalSource(day, &earlier); got != GoalSourceCarried {
		t.Fatalf("as-of before the day = %q, want %q", got, GoalSourceCarried)
	}
	// A goal recorded after the day must never be carried backwards.
	if got := classifyGoalSource(day, &later); got != GoalSourceNone {
		t.Fatalf("as-of after the day = %q, want %q", got, GoalSourceNone)
	}
}

func seedGoalRawFile(t *testing.T, db *gorm.DB) uuid.UUID {
	t.Helper()
	rawID := uuid.New()
	if err := db.Create(&models.RawFile{
		ID: rawID, SHA256: "daily-goal-carry-" + rawID.String(), OriginalFilename: "goal.xml",
		StoragePath: "/tmp/goal.xml", SourceKind: "test", UploadedVia: "test", CreatedAt: time.Now().UTC(),
	}).Error; err != nil {
		t.Fatalf("create raw file: %v", err)
	}
	t.Cleanup(func() { db.Exec("delete from tb_raw_files where id = ?", rawID) })
	return rawID
}

func seedDailySummary(t *testing.T, db *gorm.DB, row models.DailySummary) {
	t.Helper()
	if err := db.Create(&row).Error; err != nil {
		t.Fatalf("create daily summary %s: %v", row.Day.Format("2006-01-02"), err)
	}
	t.Cleanup(func() { db.Exec("delete from tb_daily_summaries where id = ?", row.ID) })
}

func mustCalendarDay(t *testing.T, value string) time.Time {
	t.Helper()
	day, err := time.Parse("2006-01-02", value)
	if err != nil {
		t.Fatalf("parse %q: %v", value, err)
	}
	return day
}

func calendarDayPtr(day time.Time) *time.Time { return &day }

func assertGoalAsOf(t *testing.T, label string, asOf *time.Time, want string) {
	t.Helper()
	if want == "" {
		if asOf != nil {
			t.Fatalf("%s as-of = %s, want none", label, asOf.Format("2006-01-02"))
		}
		return
	}
	if asOf == nil {
		t.Fatalf("%s as-of = none, want %s", label, want)
	}
	if got := asOf.Format("2006-01-02"); got != want {
		t.Fatalf("%s as-of = %s, want %s", label, got, want)
	}
}
