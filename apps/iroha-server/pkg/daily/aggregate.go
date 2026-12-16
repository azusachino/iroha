package daily

import (
	"errors"
	"sort"
	"time"

	"gorm.io/gorm"
)

type AggregateFilters struct {
	From        *time.Time
	To          *time.Time
	Granularity string
}

// AggregateBucket is one period's rollup. Ring fields are per-day averages
// over the summary rows that observed them, and are nil when the period has
// no ring data at all -- a real 0 average and missing data stay distinct.
// MoveClosedPct is nil unless the period has at least one goal-bearing day.
// Metrics holds a per-day average per metric slug (steps, vitals, …) so new
// metrics need no API change -- same open-ended shape as tb_daily_metrics.
type AggregateBucket struct {
	Period         time.Time         `json:"period"`
	Days           int               `json:"days"`
	MoveKcalAvg    *float64          `json:"move_kcal_avg"`
	ExerciseMinAvg *float64          `json:"exercise_min_avg"`
	StandHoursAvg  *float64          `json:"stand_hours_avg"`
	MoveClosedPct  *float64          `json:"move_closed_pct"`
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
	Period       time.Time
	MoveAvg      *float64
	ExerciseAvg  *float64
	StandAvg     *float64
	MoveGoalDays int
	MoveClosed   int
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

	// Q1: ring averages over tb_daily_summaries. The table also holds
	// HAE-only days whose rings the source never sent (zero values, no
	// goal), so closure counts only days that actually carry a positive
	// effective Move goal -- a goal-less day is not a failed day, and must
	// not dilute the share. Closure is judged against the effective goal,
	// the same value the day view draws, so the two pages cannot disagree.
	var ringRows []ringAggregateRow
	if err := applyRange(s.db.Table(dailySummariesTable + " as s")).
		Select(period + ` as period,
			avg(s.move_kcal) as move_avg,
			avg(s.exercise_min) as exercise_avg,
			avg(s.stand_hours) as stand_avg,
			count(*) filter (where goal_move.goal > 0 and s.move_kcal is not null)::int as move_goal_days,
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
		if r.MoveGoalDays > 0 {
			pct := float64(r.MoveClosed) / float64(r.MoveGoalDays) * 100
			b.MoveClosedPct = &pct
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
