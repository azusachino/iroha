package daily

import (
	"context"
	"fmt"
	"time"

	"gorm.io/gorm"
)

const (
	defaultPageLimit    = 50
	dailySummariesTable = "tb_daily_summaries"
	dailyMetricsTable   = "tb_daily_metrics"
)

type ListFilters struct {
	From   *time.Time
	To     *time.Time
	Limit  int
	Cursor *Cursor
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
