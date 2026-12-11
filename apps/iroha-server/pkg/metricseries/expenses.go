package metricseries

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/expenses"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/metrics"
)

type ExpenseServiceSource struct {
	Service *expenses.Service
}

func (s ExpenseServiceSource) ExpenseValues(from, to time.Time) ([]ExpenseMetricValue, error) {
	rows, err := s.Service.PeriodExpenses(expenses.PeriodFilters{From: from, To: to})
	if err != nil {
		return nil, err
	}
	values := make([]ExpenseMetricValue, len(rows))
	for index, row := range rows {
		values[index] = ExpenseMetricValue{
			OccurredOn:  row.OccurredOn,
			Currency:    row.Currency,
			Category:    row.Category,
			AmountMinor: row.AmountMinor,
			Source:      row.Source,
		}
	}
	return values, nil
}

func expenseDimensionSeries(periods []string, values []ExpenseMetricValue, definition metrics.Definition, request Request, selection map[string]string) metrics.DimensionSeries {
	type bucket struct {
		amount int64
		count  int
		days   map[string]struct{}
	}
	buckets := make(map[string]*bucket, len(periods))
	for _, period := range periods {
		buckets[period] = &bucket{days: map[string]struct{}{}}
	}
	for _, expense := range values {
		if currency, ok := selection["currency"]; !ok || expense.Currency != currency {
			continue
		}
		if category, ok := selection["category"]; ok && expense.Category != category {
			continue
		}
		period := dateInLocation(expense.OccurredOn, request.Timezone).Format("2006-01-02")
		switch request.Grain {
		case "month":
			period = dateInLocation(expense.OccurredOn, request.Timezone).Format("2006-01")
		case "year":
			period = dateInLocation(expense.OccurredOn, request.Timezone).Format("2006")
		}
		bucket, ok := buckets[period]
		if !ok {
			continue
		}
		bucket.amount += expense.AmountMinor
		bucket.count++
		bucket.days[dateInLocation(expense.OccurredOn, request.Timezone).Format("2006-01-02")] = struct{}{}
	}
	points := make([]metrics.Point, 0, len(periods))
	for _, period := range periods {
		bucket := buckets[period]
		point := metrics.Point{Period: period, ObservedDays: len(bucket.days)}
		if definition.ID == "expenses.amount_minor" {
			point.Minor = true
			if bucket.count > 0 {
				value := bucket.amount
				point.ValueMinor = &value
			}
		} else if bucket.count > 0 {
			value := float64(bucket.count)
			point.Value = &value
		}
		points = append(points, point)
	}
	return dimensionSeries(points, valuesToSources(values, func(value ExpenseMetricValue) string {
		if currency, ok := selection["currency"]; !ok || value.Currency != currency {
			return ""
		}
		if category, ok := selection["category"]; ok && value.Category != category {
			return ""
		}
		return value.Source
	}), definition)
}
