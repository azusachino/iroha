package metricseries

import (
	"context"
	"sort"
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/metrics"
)

type Service struct {
	registry   *metrics.Registry
	daily      DailyMetricSource
	activities ActivityMetricSource
	expenses   ExpenseMetricSource
	sleep      SleepMetricSource
	media      MediaMetricSource
}

func NewService(registry *metrics.Registry, daily DailyMetricSource, activities ActivityMetricSource, expenses ExpenseMetricSource, sleep SleepMetricSource, media MediaMetricSource) *Service {
	return &Service{registry: registry, daily: daily, activities: activities, expenses: expenses, sleep: sleep, media: media}
}

func (s *Service) Series(ctx context.Context, request Request) (metrics.Series, error) {
	definition, err := s.registry.Get(request.MetricID)
	if err != nil {
		return metrics.Series{}, ErrMetricNotFound
	}
	if !contains(definition.SupportedGrains, request.Grain) || request.Timezone == nil || !request.From.Before(request.To) {
		return metrics.Series{}, ErrInvalidRequest
	}
	periods, err := metrics.BuildPeriods(request.From, request.To, request.Grain, request.Timezone)
	if err != nil {
		return metrics.Series{}, ErrInvalidRequest
	}
	selections, err := dimensionSelections(definition, request.Dimensions)
	if err != nil {
		return metrics.Series{}, ErrInvalidRequest
	}
	var (
		dailyValues    []DailyMetricValue
		activityValues []ActivityMetricValue
		expenseValues  []ExpenseMetricValue
		sleepValues    []SleepMetricValue
		mediaValues    []MediaMetricValue
	)
	switch request.MetricID {
	case "health.distance_km", "health.exercise_min", "health.flights", "health.hrv_sdnn", "health.move_kcal", "health.resting_hr", "health.stand_hours", "health.steps":
		if s.daily == nil || len(selections) != 1 || len(selections[0]) != 0 {
			return metrics.Series{}, ErrInvalidRequest
		}
		dailyValues, err = s.daily.MetricValues(ctx, request.MetricID[len("health."):], request.From, request.To)
	case "movement.activity_count", "movement.distance_m", "movement.duration_s":
		if s.activities == nil {
			return metrics.Series{}, ErrInvalidRequest
		}
		activityValues, err = s.activities.ActivityValues(request.From, request.To, request.Timezone.String())
	case "expenses.amount_minor", "expenses.count":
		if s.expenses == nil {
			return metrics.Series{}, ErrInvalidRequest
		}
		expenseValues, err = s.expenses.ExpenseValues(request.From, request.To)
	case "sleep.asleep_s", "sleep.efficiency":
		if s.sleep == nil {
			return metrics.Series{}, ErrInvalidRequest
		}
		sleepValues, err = s.sleep.SleepValues(request.From, request.To)
	case "media.completed_count":
		if s.media == nil {
			return metrics.Series{}, ErrInvalidRequest
		}
		mediaValues, err = s.media.MediaValues(request.From, request.To)
	default:
		return metrics.Series{}, ErrInvalidRequest
	}
	if err != nil {
		return metrics.Series{}, err
	}
	series := make([]metrics.DimensionSeries, 0, len(selections))
	for _, selection := range selections {
		var dimensionSeries metrics.DimensionSeries
		switch request.MetricID {
		case "health.distance_km", "health.exercise_min", "health.flights", "health.hrv_sdnn", "health.move_kcal", "health.resting_hr", "health.stand_hours", "health.steps":
			dimensionSeries = dailyDimensionSeries(periods, dailyValues, definition, request)
		case "movement.activity_count", "movement.distance_m", "movement.duration_s":
			dimensionSeries = activityDimensionSeries(periods, activityValues, definition, request, selection)
		case "expenses.amount_minor", "expenses.count":
			dimensionSeries = expenseDimensionSeries(periods, expenseValues, definition, request, selection)
		case "sleep.asleep_s", "sleep.efficiency":
			dimensionSeries = sleepDimensionSeries(periods, sleepValues, definition, request, selection)
		case "media.completed_count":
			dimensionSeries = mediaDimensionSeries(periods, mediaValues, definition, request, selection)
		}
		dimensionSeries.Dimensions = selection
		series = append(series, dimensionSeries)
	}
	return metrics.Series{
		Schema:    "metric-series.v1",
		MetricID:  definition.ID,
		Label:     definition.Label,
		Unit:      definition.Unit,
		ValueType: definition.ValueType,
		Period: metrics.Period{
			Grain:    request.Grain,
			From:     request.From.In(request.Timezone).Format("2006-01-02"),
			To:       request.To.In(request.Timezone).Format("2006-01-02"),
			Timezone: request.Timezone.String(),
		},
		Series: series,
	}, nil
}

func dimensionSeries(points []metrics.Point, sourceKinds []string, definition metrics.Definition) metrics.DimensionSeries {
	observedPeriods := 0
	for _, point := range points {
		if point.ObservedDays > 0 {
			observedPeriods++
		}
	}
	return metrics.DimensionSeries{
		Points: points,
		Coverage: metrics.Coverage{
			ExpectedPeriods: len(points), ObservedPeriods: observedPeriods,
			ObservationState: observationState(observedPeriods, len(points)), CollectionCompleteness: "unknown",
		},
		Source: metrics.Source{
			Kind:        definition.Kind,
			Method:      definition.AggregationVersion,
			SourceKinds: sourceKinds,
		},
	}
}

func observationState(observed, expected int) string {
	switch {
	case observed == 0:
		return "empty"
	case observed < expected:
		return "partial"
	default:
		return "observed"
	}
}

func valuesToSources[T any](values []T, source func(T) string) []string {
	seen := map[string]struct{}{}
	for _, value := range values {
		if kind := source(value); kind != "" {
			seen[kind] = struct{}{}
		}
	}
	result := make([]string, 0, len(seen))
	for kind := range seen {
		result = append(result, kind)
	}
	sort.Strings(result)
	return result
}

func dimensionSelections(definition metrics.Definition, requested map[string][]string) ([]map[string]string, error) {
	selections := []map[string]string{{}}
	for _, dimension := range definition.Dimensions {
		values := dimension.Values
		if selected, ok := requested[dimension.ID]; ok {
			values = selected
		} else if dimension.Required {
			return nil, ErrInvalidRequest
		} else if !dimension.ExpandByDefault {
			continue
		}
		if len(values) == 0 {
			return nil, ErrInvalidRequest
		}
		for _, value := range values {
			if !contains(dimension.Values, value) {
				return nil, ErrInvalidRequest
			}
		}
		next := make([]map[string]string, 0, len(selections)*len(values))
		for _, selection := range selections {
			for _, value := range values {
				copySelection := cloneSelection(selection)
				copySelection[dimension.ID] = value
				next = append(next, copySelection)
			}
		}
		selections = next
	}
	for name := range requested {
		found := false
		for _, dimension := range definition.Dimensions {
			if dimension.ID == name {
				found = true
				break
			}
		}
		if !found {
			return nil, ErrInvalidRequest
		}
	}
	if len(selections) > 32 {
		return nil, ErrInvalidRequest
	}
	return selections, nil
}

func cloneSelection(selection map[string]string) map[string]string {
	clone := make(map[string]string, len(selection)+1)
	for key, value := range selection {
		clone[key] = value
	}
	return clone
}

func dateInLocation(value time.Time, location *time.Location) time.Time {
	return time.Date(value.Year(), value.Month(), value.Day(), 0, 0, 0, 0, location)
}

func instantDateInLocation(value time.Time, location *time.Location) time.Time {
	local := value.In(location)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, location)
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}
