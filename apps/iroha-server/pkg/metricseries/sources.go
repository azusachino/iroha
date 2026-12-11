package metricseries

import (
	"context"
	"errors"
	"time"
)

var (
	ErrMetricNotFound = errors.New("metric not found")
	ErrInvalidRequest = errors.New("invalid metric series request")
)

type Request struct {
	MetricID   string
	From       time.Time
	To         time.Time
	Grain      string
	Timezone   *time.Location
	Dimensions map[string][]string
}

type DailyMetricValue struct {
	Day    time.Time
	Value  float64
	Unit   string
	Source string
}

type DailyMetricSource interface {
	MetricValues(context.Context, string, time.Time, time.Time) ([]DailyMetricValue, error)
}

type ActivityMetricValue struct {
	StartedAt time.Time
	Sport     string
	DistanceM *float64
	DurationS *int
	Source    string
}

type ActivityMetricSource interface {
	ActivityValues(time.Time, time.Time, string) ([]ActivityMetricValue, error)
}

type ExpenseMetricValue struct {
	OccurredOn  time.Time
	Currency    string
	Category    string
	AmountMinor int64
	Source      string
}

type ExpenseMetricSource interface {
	ExpenseValues(time.Time, time.Time) ([]ExpenseMetricValue, error)
}

type SleepMetricValue struct {
	WakeDate   time.Time
	SleepKind  string
	AsleepS    int
	Efficiency float64
	Source     string
}

type SleepMetricSource interface {
	SleepValues(time.Time, time.Time) ([]SleepMetricValue, error)
}

type MediaMetricValue struct {
	CompletedAt time.Time
	MediaKind   string
	Source      string
}

type MediaMetricSource interface {
	MediaValues(time.Time, time.Time) ([]MediaMetricValue, error)
}
