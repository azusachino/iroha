package metricseries

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/metrics"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/sleep"
)

type SleepServiceSource struct {
	Service *sleep.Service
}

func (s SleepServiceSource) SleepValues(from, to time.Time) ([]SleepMetricValue, error) {
	rows, err := s.Service.PeriodSessions(sleep.PeriodFilters{From: from, To: to})
	if err != nil {
		return nil, err
	}
	values := make([]SleepMetricValue, len(rows))
	for index, row := range rows {
		values[index] = SleepMetricValue{WakeDate: row.WakeDate, SleepKind: row.SleepKind, AsleepS: row.AsleepS, Efficiency: row.Efficiency, Source: row.Source}
	}
	return values, nil
}

func sleepDimensionSeries(periods []string, values []SleepMetricValue, definition metrics.Definition, request Request, selection map[string]string) metrics.DimensionSeries {
	type bucket struct {
		sum   float64
		count int
		days  map[string]struct{}
	}
	buckets := make(map[string]*bucket, len(periods))
	for _, period := range periods {
		buckets[period] = &bucket{days: map[string]struct{}{}}
	}
	for _, sleep := range values {
		kind, ok := selection["sleep_kind"]
		if !ok || sleep.SleepKind != kind {
			continue
		}
		value := float64(sleep.AsleepS)
		if definition.ID == "sleep.efficiency" {
			value = sleep.Efficiency
		}
		period := dateInLocation(sleep.WakeDate, request.Timezone).Format("2006-01-02")
		switch request.Grain {
		case "month":
			period = dateInLocation(sleep.WakeDate, request.Timezone).Format("2006-01")
		case "year":
			period = dateInLocation(sleep.WakeDate, request.Timezone).Format("2006")
		}
		bucket, ok := buckets[period]
		if !ok {
			continue
		}
		bucket.sum += value
		bucket.count++
		bucket.days[dateInLocation(sleep.WakeDate, request.Timezone).Format("2006-01-02")] = struct{}{}
	}
	points := make([]metrics.Point, 0, len(periods))
	for _, period := range periods {
		bucket := buckets[period]
		point := metrics.Point{Period: period, ObservedDays: len(bucket.days)}
		if bucket.count > 0 {
			value := bucket.sum / float64(bucket.count)
			point.Value = &value
		}
		points = append(points, point)
	}
	return dimensionSeries(points, valuesToSources(values, func(value SleepMetricValue) string {
		if kind, ok := selection["sleep_kind"]; !ok || value.SleepKind != kind {
			return ""
		}
		return value.Source
	}), definition)
}
