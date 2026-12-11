package metricseries

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/activities"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/metrics"
)

type ActivityServiceSource struct {
	Service *activities.Service
}

func (s ActivityServiceSource) ActivityValues(from, to time.Time, timezone string) ([]ActivityMetricValue, error) {
	rows, err := s.Service.PeriodActivities(activities.PeriodFilters{From: from, To: to, Timezone: timezone})
	if err != nil {
		return nil, err
	}
	values := make([]ActivityMetricValue, len(rows))
	for index, row := range rows {
		values[index] = ActivityMetricValue{
			StartedAt: row.StartedAt,
			Sport:     metricSport(row.SportType),
			DistanceM: row.DistanceM,
			DurationS: row.DurationS,
			Source:    row.SourceKind,
		}
	}
	return values, nil
}

func metricSport(value string) string {
	switch observations.NormalizeSport(value) {
	case "hike":
		return "hike"
	case "ride":
		return "ride"
	case "run":
		return "run"
	case "swim":
		return "swim"
	case "walk":
		return "walk"
	default:
		return "other"
	}
}

func activityDimensionSeries(periods []string, values []ActivityMetricValue, definition metrics.Definition, request Request, selection map[string]string) metrics.DimensionSeries {
	type bucket struct {
		sum   float64
		count int
		days  map[string]struct{}
	}
	buckets := make(map[string]*bucket, len(periods))
	for _, period := range periods {
		buckets[period] = &bucket{days: map[string]struct{}{}}
	}
	for _, activity := range values {
		if sport, ok := selection["sport"]; ok && activity.Sport != sport {
			continue
		}
		value, ok := activityValue(definition.ID, activity)
		if !ok {
			continue
		}
		period := instantDateInLocation(activity.StartedAt, request.Timezone).Format("2006-01-02")
		switch request.Grain {
		case "month":
			period = instantDateInLocation(activity.StartedAt, request.Timezone).Format("2006-01")
		case "year":
			period = instantDateInLocation(activity.StartedAt, request.Timezone).Format("2006")
		}
		bucket, ok := buckets[period]
		if !ok {
			continue
		}
		bucket.sum += value
		bucket.count++
		bucket.days[instantDateInLocation(activity.StartedAt, request.Timezone).Format("2006-01-02")] = struct{}{}
	}
	points := make([]metrics.Point, 0, len(periods))
	for _, period := range periods {
		bucket := buckets[period]
		point := metrics.Point{Period: period, ObservedDays: len(bucket.days)}
		if bucket.count > 0 {
			value := bucket.sum
			point.Value = &value
		}
		points = append(points, point)
	}
	return dimensionSeries(points, valuesToSources(values, func(value ActivityMetricValue) string {
		if sport, ok := selection["sport"]; ok && value.Sport != sport {
			return ""
		}
		if _, ok := activityValue(definition.ID, value); !ok {
			return ""
		}
		return value.Source
	}), definition)
}

func activityValue(metricID string, activity ActivityMetricValue) (float64, bool) {
	switch metricID {
	case "movement.activity_count":
		return 1, true
	case "movement.distance_m":
		if activity.DistanceM == nil {
			return 0, false
		}
		return *activity.DistanceM, true
	case "movement.duration_s":
		if activity.DurationS == nil {
			return 0, false
		}
		return float64(*activity.DurationS), true
	default:
		return 0, false
	}
}
