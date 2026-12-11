package daily

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	defaultPageLimit    = 50
	dailySummariesTable = "tb_daily_summaries"
	dailyMetricsTable   = "tb_daily_metrics"
)

var ErrInvalidCursor = errors.New("invalid cursor")

type Cursor struct {
	Day time.Time
	ID  uuid.UUID
}

func EncodeCursor(cursor Cursor) string {
	raw := cursor.Day.UTC().Format("2006-01-02") + "|" + cursor.ID.String()
	return base64.RawURLEncoding.EncodeToString([]byte(raw))
}

func DecodeCursor(value string) (Cursor, error) {
	decoded, err := base64.RawURLEncoding.DecodeString(value)
	if err != nil {
		return Cursor{}, ErrInvalidCursor
	}
	dayValue, idValue, ok := strings.Cut(string(decoded), "|")
	if !ok {
		return Cursor{}, ErrInvalidCursor
	}
	day, err := time.Parse("2006-01-02", dayValue)
	if err != nil {
		return Cursor{}, ErrInvalidCursor
	}
	id, err := uuid.Parse(idValue)
	if err != nil {
		return Cursor{}, ErrInvalidCursor
	}
	return Cursor{Day: day, ID: id}, nil
}

type ListFilters struct {
	From   *time.Time
	To     *time.Time
	Limit  int
	Cursor *Cursor
}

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

type MetricValue struct {
	Day    time.Time
	Value  float64
	Unit   string
	Source string
}

type Page struct {
	Items      []Row
	NextCursor *Cursor
	HasMore    bool
}

type AggregateFilters struct {
	From        *time.Time
	To          *time.Time
	Granularity string
}

// AggregateBucket is one period's rollup. Ring fields are per-day averages over
// real ring days; Metrics holds a per-day average per metric slug (steps,
// vitals, …) so new metrics need no API change — same open-ended shape as
// tb_daily_metrics.
type AggregateBucket struct {
	Period         time.Time         `json:"period"`
	Days           int               `json:"days"`
	MoveKcalAvg    float64           `json:"move_kcal_avg"`
	ExerciseMinAvg float64           `json:"exercise_min_avg"`
	StandHoursAvg  float64           `json:"stand_hours_avg"`
	MoveClosedPct  float64           `json:"move_closed_pct"`
	Metrics        []MetricAggregate `json:"metrics"`
}

type MetricAggregate struct {
	Metric       string  `json:"metric"`
	Value        float64 `json:"value"`
	Unit         string  `json:"unit"`
	ObservedDays int     `json:"observed_days"`
}

type PeriodFilters struct {
	From time.Time
	To   time.Time
}

type PeriodReport struct {
	ObservedDays   int
	MetricAverages []MetricAggregate
}

type ringAggregateRow struct {
	Period      time.Time
	MoveAvg     float64
	ExerciseAvg float64
	StandAvg    float64
	RingDays    int
	MoveClosed  int
}

type metricAggregateRow struct {
	Period       time.Time
	Metric       string
	Unit         string
	Avg          float64
	ObservedDays int
}

type dayAggregateRow struct {
	Period time.Time
	Days   int
}

type Service struct {
	db *gorm.DB
}

func NewService(db *gorm.DB) *Service {
	return &Service{db: db}
}

// WithDB returns a read-only service view backed by db. Report assembly uses
// this to bind all domain queries to one database snapshot.
func (s *Service) WithDB(db *gorm.DB) *Service {
	copy := *s
	copy.db = db
	return &copy
}

// Dates returns the canonical calendar days represented by any domain. Date
// columns are already calendar values; timestamp columns are projected into
// the caller's IANA timezone before their date is taken.
func (s *Service) Dates(timezone string) ([]time.Time, error) {
	var dates []time.Time
	err := s.db.Raw(`
		select day from (
			select day from `+dailySummariesTable+`
			union
			select day from `+dailyMetricsTable+`
			union
			select (started_at at time zone ?)::date as day from tb_activities
			union
			select wake_date as day from tb_sleep_sessions
			union
			select (event_at at time zone ?)::date as day
			from tb_media_consumption_events
			where event_at is not null
		) as days
		order by day desc`, timezone, timezone).Scan(&dates).Error
	if dates == nil {
		dates = []time.Time{}
	}
	if err != nil {
		return dates, fmt.Errorf("list canonical dates: %w", err)
	}
	return dates, nil
}

// Bounds returns the earliest and latest calendar days represented by any
// domain -- the same cross-domain union Dates uses, reduced to its two
// ends instead of the full list. maxDate is capped at now (in the
// requested timezone) so a bad-import row with a future timestamp can
// never widen the navigable range; the past is never capped. ok is false
// when no domain has any record yet.
func (s *Service) Bounds(now time.Time, timezone string) (minDate, maxDate string, ok bool, err error) {
	location, err := time.LoadLocation(timezone)
	if err != nil {
		return "", "", false, fmt.Errorf("load timezone: %w", err)
	}
	zone := location.String()
	var row struct {
		Min *string
		Max *string
	}
	queryErr := s.db.Raw(`
		select to_char(min(day), 'YYYY-MM-DD') as min, to_char(max(day), 'YYYY-MM-DD') as max from (
			select day from `+dailySummariesTable+`
			union
			select day from `+dailyMetricsTable+`
			union
			select (started_at at time zone ?)::date as day from tb_activities
			union
			select wake_date as day from tb_sleep_sessions
			union
			select (event_at at time zone ?)::date as day
			from tb_media_consumption_events
			where event_at is not null
		) as days`, zone, zone).Scan(&row).Error
	if queryErr != nil {
		return "", "", false, fmt.Errorf("daily bounds: %w", queryErr)
	}
	if row.Min == nil || row.Max == nil {
		return "", "", false, nil
	}
	nowDate := now.In(location).Format("2006-01-02")
	maxDate = *row.Max
	if maxDate > nowDate {
		maxDate = nowDate
	}
	if *row.Min > maxDate {
		// Every real row across every domain is dated after now (test
		// fixtures or bad imports) -- there is no usable historical range.
		return "", "", false, nil
	}
	return *row.Min, maxDate, true, nil
}

func (s *Service) MetricValues(ctx context.Context, metric string, from, to time.Time) ([]MetricValue, error) {
	var values []MetricValue
	if column, unit, ok := summaryMetricColumn(metric); ok {
		err := s.db.WithContext(ctx).Table(dailySummariesTable).
			Select("day, "+column+" as value, ? as unit, source", unit).
			Where("day >= ? and day < ?", from, to).
			Order("day asc").
			Scan(&values).Error
		return values, err
	}
	err := s.db.WithContext(ctx).Table(dailyMetricsTable).
		Select("day, value, unit, source").
		Where("metric = ? and day >= ? and day < ?", metric, from, to).
		Order("day asc").
		Scan(&values).Error
	return values, err
}

func summaryMetricColumn(metric string) (string, string, bool) {
	switch metric {
	case "move_kcal":
		return "move_kcal", "kcal", true
	case "exercise_min":
		return "exercise_min", "min", true
	case "stand_hours":
		return "stand_hours", "h", true
	default:
		return "", "", false
	}
}

func (s *Service) List(filters ListFilters) (Page, error) {
	limit := filters.Limit
	if limit <= 0 || limit > 100 {
		limit = defaultPageLimit
	}

	query := s.db.Table(`(
		select day from ` + dailySummariesTable + `
		union
		select day from ` + dailyMetricsTable + `
	) as days`).
		Select(`coalesce(s.id, anchor.id) as id, days.day,
			s.id is not null as ring_present,
			coalesce(s.move_kcal, 0) as move_kcal,
			coalesce(s.move_goal_kcal, 0) as move_goal_kcal,
			coalesce(s.exercise_min, 0) as exercise_min,
			coalesce(s.exercise_goal_min, 0) as exercise_goal_min,
			coalesce(s.stand_hours, 0) as stand_hours,
			coalesce(s.stand_goal_hours, 0) as stand_goal_hours,
			goal_move.goal as move_goal_value, goal_move.as_of as move_goal_as_of,
			goal_exercise.goal as exercise_goal_value, goal_exercise.as_of as exercise_goal_as_of,
			goal_stand.goal as stand_goal_value, goal_stand.as_of as stand_goal_as_of,
			baseline.move_baseline, baseline.exercise_baseline, baseline.stand_baseline,
			coalesce(s.source, anchor.source, '') as source,
			coalesce(s.first_raw_file_id, anchor.first_raw_file_id) as first_raw_file_id,
			coalesce(s.created_at, anchor.created_at) as created_at,
			coalesce(s.updated_at, anchor.updated_at) as updated_at,
			steps.value as steps, distance.value as distance_km, flights.value as flights,
			resting_hr.value as resting_hr, walking_hr_avg.value as walking_hr_avg,
			hrv_sdnn.value as hrv_sdnn, spo2_avg.value as spo2_avg,
			spo2_min.value as spo2_min, respiratory_rate.value as respiratory_rate,
			vo2max.value as vo2max, body_mass_kg.value as body_mass_kg`).
		Joins("left join " + dailySummariesTable + " as s on s.day = days.day").
		Joins(effectiveGoalJoin("goal_move", "move_goal_kcal", "days.day")).
		Joins(effectiveGoalJoin("goal_exercise", "exercise_goal_min", "days.day")).
		Joins(effectiveGoalJoin("goal_stand", "stand_goal_hours", "days.day")).
		Joins(baselineJoin("baseline", "days.day")).
		Joins(`left join lateral (
			select id, first_raw_file_id, source, created_at, updated_at
			from ` + dailyMetricsTable + ` where day = days.day order by id limit 1
		) as anchor on true`).
		Joins("left join " + dailyMetricsTable + " as steps on steps.day = days.day and steps.metric = 'steps'").
		Joins("left join " + dailyMetricsTable + " as distance on distance.day = days.day and distance.metric = 'distance_km'").
		Joins("left join " + dailyMetricsTable + " as flights on flights.day = days.day and flights.metric = 'flights'").
		Joins("left join " + dailyMetricsTable + " as resting_hr on resting_hr.day = days.day and resting_hr.metric = 'resting_hr'").
		Joins("left join " + dailyMetricsTable + " as walking_hr_avg on walking_hr_avg.day = days.day and walking_hr_avg.metric = 'walking_hr_avg'").
		Joins("left join " + dailyMetricsTable + " as hrv_sdnn on hrv_sdnn.day = days.day and hrv_sdnn.metric = 'hrv_sdnn'").
		Joins("left join " + dailyMetricsTable + " as spo2_avg on spo2_avg.day = days.day and spo2_avg.metric = 'spo2_avg'").
		Joins("left join " + dailyMetricsTable + " as spo2_min on spo2_min.day = days.day and spo2_min.metric = 'spo2_min'").
		Joins("left join " + dailyMetricsTable + " as respiratory_rate on respiratory_rate.day = days.day and respiratory_rate.metric = 'respiratory_rate'").
		Joins("left join " + dailyMetricsTable + " as vo2max on vo2max.day = days.day and vo2max.metric = 'vo2max'").
		Joins("left join " + dailyMetricsTable + " as body_mass_kg on body_mass_kg.day = days.day and body_mass_kg.metric = 'body_mass_kg'")
	if filters.From != nil {
		query = query.Where("days.day >= ?", *filters.From)
	}
	if filters.To != nil {
		query = query.Where("days.day < ?", *filters.To)
	}
	if filters.Cursor != nil {
		query = query.Where("(days.day, coalesce(s.id, anchor.id)) < (?, ?)", filters.Cursor.Day, filters.Cursor.ID)
	}

	var rows []Row
	if err := query.Order("days.day desc, coalesce(s.id, anchor.id) desc").Limit(limit + 1).Scan(&rows).Error; err != nil {
		return Page{}, err
	}
	page := Page{Items: rows}
	if len(rows) > limit {
		page.Items = rows[:limit]
		page.HasMore = true
		last := page.Items[len(page.Items)-1]
		page.NextCursor = &Cursor{Day: last.Day, ID: last.ID}
	}
	return page, nil
}

// Aggregates rolls daily rows up per month/year. Rings and metrics live in
// different tables (tb_daily_summaries vs the long tb_daily_metrics), so this
// merges three grouped queries by period: ring averages + move-ring-closed
// share, per-metric averages, and a distinct-day count across both tables.
func (s *Service) Aggregates(filters AggregateFilters) ([]AggregateBucket, error) {
	period := "date_trunc('month', day::timestamp)"
	if filters.Granularity == "year" {
		period = "date_trunc('year', day::timestamp)"
	}
	applyRange := func(q *gorm.DB) *gorm.DB {
		if filters.From != nil {
			q = q.Where("day >= ?", *filters.From)
		}
		if filters.To != nil {
			q = q.Where("day < ?", *filters.To)
		}
		return q
	}

	// Q1: ring averages — only real ring days live in tb_daily_summaries. A
	// closed ring is judged against the effective goal, the same value the day
	// view draws, so the two pages cannot disagree about closure.
	var ringRows []ringAggregateRow
	if err := applyRange(s.db.Table(dailySummariesTable + " as s")).
		Select(period + ` as period,
			coalesce(avg(s.move_kcal),0) as move_avg,
			coalesce(avg(s.exercise_min),0) as exercise_avg,
			coalesce(avg(s.stand_hours),0) as stand_avg,
			count(*)::int as ring_days,
			count(*) filter (where goal_move.goal > 0 and s.move_kcal >= goal_move.goal)::int as move_closed`).
		Joins(effectiveGoalJoin("goal_move", "move_goal_kcal", "s.day")).
		Group("period").Scan(&ringRows).Error; err != nil {
		return nil, err
	}

	// Q2: per-metric per-day averages from the long metrics table.
	var metricRows []metricAggregateRow
	if err := applyRange(s.db.Table(dailyMetricsTable)).
		Select(period + ` as period, metric, unit, coalesce(avg(value),0) as avg, count(distinct day)::int as observed_days`).
		Group("period, metric, unit").Scan(&metricRows).Error; err != nil {
		return nil, err
	}

	// Q3: distinct calendar days per period across both tables.
	var dayRows []dayAggregateRow
	if err := applyRange(s.db.Table(`(
		select day from ` + dailySummariesTable + `
		union
		select day from ` + dailyMetricsTable + `
	) as d`)).
		Select(period + ` as period, count(distinct day)::int as days`).
		Group("period").Scan(&dayRows).Error; err != nil {
		return nil, err
	}

	return mergeAggregateRows(ringRows, metricRows, dayRows), nil
}

func (s *Service) PeriodReport(filters PeriodFilters) (PeriodReport, error) {
	if !filters.From.Before(filters.To) {
		return PeriodReport{}, errors.New("period from must be before to")
	}
	from := filters.From.UTC()
	to := filters.To.UTC()
	var metrics []MetricAggregate
	if err := s.db.Table(dailyMetricsTable).
		Select("metric, unit, avg(value) as value, count(distinct day)::int as observed_days").
		Where("day >= ? and day < ?", from, to).
		Group("metric, unit").Order("metric asc, unit asc").Scan(&metrics).Error; err != nil {
		return PeriodReport{}, err
	}
	var observedDays int64
	if err := s.db.Table(`(
		select day from `+dailySummariesTable+` where day >= ? and day < ?
		union
		select day from `+dailyMetricsTable+` where day >= ? and day < ?
	) as days`, from, to, from, to).Count(&observedDays).Error; err != nil {
		return PeriodReport{}, err
	}
	if metrics == nil {
		metrics = []MetricAggregate{}
	}
	return PeriodReport{ObservedDays: int(observedDays), MetricAverages: metrics}, nil
}

func mergeAggregateRows(ringRows []ringAggregateRow, metricRows []metricAggregateRow, dayRows []dayAggregateRow) []AggregateBucket {
	byKey := map[int64]*AggregateBucket{}
	var order []int64
	getb := func(p time.Time) *AggregateBucket {
		k := p.UnixNano()
		b, ok := byKey[k]
		if !ok {
			b = &AggregateBucket{Period: p, Metrics: make([]MetricAggregate, 0)}
			byKey[k] = b
			order = append(order, k)
		}
		return b
	}
	for _, r := range ringRows {
		b := getb(r.Period)
		b.MoveKcalAvg = r.MoveAvg
		b.ExerciseMinAvg = r.ExerciseAvg
		b.StandHoursAvg = r.StandAvg
		if r.RingDays > 0 {
			b.MoveClosedPct = float64(r.MoveClosed) / float64(r.RingDays) * 100
		}
	}
	for _, r := range dayRows {
		getb(r.Period).Days = r.Days
	}
	for _, r := range metricRows {
		getb(r.Period).Metrics = append(getb(r.Period).Metrics, MetricAggregate{
			Metric: r.Metric, Value: r.Avg, Unit: r.Unit, ObservedDays: r.ObservedDays,
		})
	}
	sort.Slice(order, func(i, j int) bool { return order[i] < order[j] })
	buckets := make([]AggregateBucket, 0, len(order))
	for _, k := range order {
		bucket := byKey[k]
		sort.Slice(bucket.Metrics, func(i, j int) bool {
			if bucket.Metrics[i].Metric == bucket.Metrics[j].Metric {
				return bucket.Metrics[i].Unit < bucket.Metrics[j].Unit
			}
			return bucket.Metrics[i].Metric < bucket.Metrics[j].Metric
		})
		buckets = append(buckets, *bucket)
	}
	return buckets
}
