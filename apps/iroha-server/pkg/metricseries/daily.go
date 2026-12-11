package metricseries

import (
	"context"
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/daily"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/metrics"
)

type DailyServiceSource struct {
	Service *daily.Service
}

func (s DailyServiceSource) MetricValues(ctx context.Context, metric string, from, to time.Time) ([]DailyMetricValue, error) {
	values, err := s.Service.MetricValues(ctx, metric, from, to)
	if err != nil {
		return nil, err
	}
	result := make([]DailyMetricValue, len(values))
	for index, value := range values {
		result[index] = DailyMetricValue{Day: value.Day, Value: value.Value, Unit: value.Unit, Source: value.Source}
	}
	return result, nil
}

func dailyDimensionSeries(periods []string, values []DailyMetricValue, definition metrics.Definition, request Request) metrics.DimensionSeries {
	points := rollupDailyValues(periods, values, definition.Rollup, request.Grain, request.Timezone)
	return dimensionSeries(points, valuesToSources(values, func(value DailyMetricValue) string { return value.Source }), definition)
}

func rollupDailyValues(periods []string, values []DailyMetricValue, rollup, grain string, location *time.Location) []metrics.Point {
	type bucket struct {
		count int
		sum   float64
	}
	buckets := make(map[string]*bucket, len(periods))
	for _, period := range periods {
		buckets[period] = &bucket{}
	}
	for _, value := range values {
		period := dateInLocation(value.Day, location).Format("2006-01-02")
		switch grain {
		case "month":
			period = dateInLocation(value.Day, location).Format("2006-01")
		case "year":
			period = dateInLocation(value.Day, location).Format("2006")
		}
		current, ok := buckets[period]
		if !ok {
			continue
		}
		current.sum += value.Value
		current.count++
	}
	points := make([]metrics.Point, 0, len(periods))
	for _, period := range periods {
		current := buckets[period]
		point := metrics.Point{Period: period, ObservedDays: current.count}
		if current.count > 0 {
			value := current.sum
			if rollup == "average" {
				value /= float64(current.count)
			}
			point.Value = &value
		}
		points = append(points, point)
	}
	return points
}
