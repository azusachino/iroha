package daily

import (
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
)

// GoalSource says where a day's effective ring goal came from. Apple ring
// goals are a persistent setting, so a day that recorded no goal of its own is
// read against the latest goal recorded before it -- an inference, which must
// travel labeled rather than look recorded.
type GoalSource string

const (
	// GoalSourceNone means there is neither a goal nor any recent history to
	// compare the day against; the value carries no progress claim.
	GoalSourceNone GoalSource = "none"
	// GoalSourceRecorded means the day carried its own recorded goal.
	GoalSourceRecorded GoalSource = "recorded"
	// GoalSourceCarried means the goal was recorded on an earlier day.
	GoalSourceCarried GoalSource = "carried"
	// GoalSourceBaseline means no goal was ever recorded on or before the day,
	// so it is compared against the ring's own trailing median instead. A
	// baseline is a habit reference, not a goal.
	GoalSourceBaseline GoalSource = "baseline"
)

// baselineWindowDays is the trailing window a value-only ring is compared
// against: four full weeks of that ring's own history.
const baselineWindowDays = 28

// RingGoal is one ring's effective goal for a day. AsOf names the day a
// carried goal was recorded, and Baseline holds the trailing median a
// goal-less day is compared against. Both are nil outside their own source.
type RingGoal struct {
	Value    float64
	Source   GoalSource
	AsOf     *time.Time
	Baseline *float64
}

// RingGoals is the three-ring projection of one day's effective goals.
type RingGoals struct {
	Move     RingGoal
	Exercise RingGoal
	Stand    RingGoal
}

type Row struct {
	models.DailySummary
	RingPresent bool `gorm:"column:ring_present"`
	// Effective goals, resolved by the query over each ring's recorded
	// history: the goal recorded on this day or the most recent one before it.
	MoveGoalValue     *float64   `gorm:"column:move_goal_value"`
	MoveGoalAsOf      *time.Time `gorm:"column:move_goal_as_of"`
	ExerciseGoalValue *float64   `gorm:"column:exercise_goal_value"`
	ExerciseGoalAsOf  *time.Time `gorm:"column:exercise_goal_as_of"`
	StandGoalValue    *float64   `gorm:"column:stand_goal_value"`
	StandGoalAsOf     *time.Time `gorm:"column:stand_goal_as_of"`
	// Trailing 28-day medians, computed only for days with no recorded goal.
	MoveBaseline     *float64 `gorm:"column:move_baseline"`
	ExerciseBaseline *float64 `gorm:"column:exercise_baseline"`
	StandBaseline    *float64 `gorm:"column:stand_baseline"`
	Steps            *float64
	DistanceKM       *float64
	Flights          *float64
	RestingHR        *float64
	WalkingHRAvg     *float64
	HRVSDNN          *float64 `gorm:"column:hrv_sdnn"`
	SpO2Avg          *float64
	SpO2Min          *float64
	RespiratoryRate  *float64
	VO2Max           *float64 `gorm:"column:vo2max"`
	BodyMassKG       *float64
}

// RingGoals projects the day's effective goals with their provenance. The
// stored row stays evidence: nothing here is written back.
func (r Row) RingGoals() RingGoals {
	return RingGoals{
		Move:     newRingGoal(r.Day, r.MoveGoalValue, r.MoveGoalAsOf, r.MoveBaseline),
		Exercise: newRingGoal(r.Day, r.ExerciseGoalValue, r.ExerciseGoalAsOf, r.ExerciseBaseline),
		Stand:    newRingGoal(r.Day, r.StandGoalValue, r.StandGoalAsOf, r.StandBaseline),
	}
}

func newRingGoal(day time.Time, value *float64, asOf *time.Time, baseline *float64) RingGoal {
	source := classifyGoalSource(day, asOf)
	goal := RingGoal{Source: source}
	switch source {
	case GoalSourceNone:
		// No recorded goal anywhere before the day: fall back to the day's
		// own trailing median, and only when it is a real reference.
		if baseline == nil || *baseline <= 0 {
			return goal
		}
		goal.Source = GoalSourceBaseline
		goal.Baseline = baseline
		return goal
	default:
		if value != nil {
			goal.Value = *value
		}
		if source == GoalSourceCarried {
			goal.AsOf = asOf
		}
		return goal
	}
}

// classifyGoalSource reads a goal's provenance off the day it was recorded:
// the same calendar day is recorded, an earlier one is carried, and a later
// one is never carried backwards.
func classifyGoalSource(day time.Time, asOf *time.Time) GoalSource {
	if asOf == nil {
		return GoalSourceNone
	}
	switch {
	case sameCalendarDay(*asOf, day):
		return GoalSourceRecorded
	case asOf.Before(day):
		return GoalSourceCarried
	default:
		return GoalSourceNone
	}
}

func sameCalendarDay(left, right time.Time) bool {
	return left.Format("2006-01-02") == right.Format("2006-01-02")
}

// effectiveGoalJoin resolves one ring's effective goal for the row beside it:
// the most recent day on or before that day which recorded a goal for the
// ring. A lateral keeps a whole page in one query instead of a lookup per day.
func effectiveGoalJoin(alias, goalColumn, dayExpr string) string {
	return `left join lateral (
		select day as as_of, ` + goalColumn + ` as goal
		from ` + dailySummariesTable + `
		where day <= ` + dayExpr + ` and ` + goalColumn + ` > 0
		order by day desc
		limit 1
	) as ` + alias + ` on true`
}

// baselineJoin resolves the trailing median of every ring over the
// baselineWindowDays days before the row's day. It is only read for days with
// no recorded goal, where it replaces a goal as the arc's reference.
func baselineJoin(alias, dayExpr string) string {
	return fmt.Sprintf(`left join lateral (
		select percentile_cont(0.5) within group (order by move_kcal) as move_baseline,
			percentile_cont(0.5) within group (order by exercise_min) as exercise_baseline,
			percentile_cont(0.5) within group (order by stand_hours) as stand_baseline
		from %s
		where day between %s - %d and %s - 1
	) as %s on true`, dailySummariesTable, dayExpr, baselineWindowDays, dayExpr, alias)
}
