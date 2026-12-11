package metricseries

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/metrics"
)

type MediaServiceSource struct {
	Service *media.Service
}

func (s MediaServiceSource) MediaValues(from, to time.Time) ([]MediaMetricValue, error) {
	rows, err := s.Service.CompletedMetricValues(media.PeriodFilters{From: from, To: to})
	if err != nil {
		return nil, err
	}
	values := make([]MediaMetricValue, len(rows))
	for index, row := range rows {
		values[index] = MediaMetricValue{CompletedAt: row.CompletedAt, MediaKind: row.MediaKind, Source: row.Source}
	}
	return values, nil
}

func mediaDimensionSeries(periods []string, values []MediaMetricValue, definition metrics.Definition, request Request, selection map[string]string) metrics.DimensionSeries {
	type bucket struct {
		count int
		days  map[string]struct{}
	}
	buckets := make(map[string]*bucket, len(periods))
	for _, period := range periods {
		buckets[period] = &bucket{days: map[string]struct{}{}}
	}
	for _, media := range values {
		kind, ok := selection["media_kind"]
		if !ok || media.MediaKind != kind {
			continue
		}
		period := instantDateInLocation(media.CompletedAt, request.Timezone).Format("2006-01-02")
		switch request.Grain {
		case "month":
			period = instantDateInLocation(media.CompletedAt, request.Timezone).Format("2006-01")
		case "year":
			period = instantDateInLocation(media.CompletedAt, request.Timezone).Format("2006")
		}
		bucket, ok := buckets[period]
		if !ok {
			continue
		}
		bucket.count++
		bucket.days[instantDateInLocation(media.CompletedAt, request.Timezone).Format("2006-01-02")] = struct{}{}
	}
	points := make([]metrics.Point, 0, len(periods))
	for _, period := range periods {
		bucket := buckets[period]
		point := metrics.Point{Period: period, ObservedDays: len(bucket.days)}
		if bucket.count > 0 {
			value := float64(bucket.count)
			point.Value = &value
		}
		points = append(points, point)
	}
	return dimensionSeries(points, valuesToSources(values, func(value MediaMetricValue) string {
		if kind, ok := selection["media_kind"]; !ok || value.MediaKind != kind {
			return ""
		}
		return value.Source
	}), definition)
}
