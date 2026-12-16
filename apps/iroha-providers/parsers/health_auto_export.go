package parsers

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	provider "github.com/azusachino/iroha/apps/iroha-core/provider/v1"
)

const (
	healthAutoExportInstancePrefix  = "iphone-hae:"
	DefaultHealthAutoExportInstance = healthAutoExportInstancePrefix + "primary"
	// haeTimeLayout is the only timestamp form Format v2 emits; it always
	// carries the device's UTC offset.
	haeTimeLayout = "2006-01-02 15:04:05 -0700"
	// haeMergedSleepGapS is how much unaccounted time a rolled-up HAE sleep
	// summary may hold before it is read as merged non-contiguous sessions
	// (a night plus a later nap), not one continuous night.
	haeMergedSleepGapS = 7200
	// kilojoulesPerKilocalorie converts energy reported in kJ.
	kilojoulesPerKilocalorie = 4.184
)

type HealthAutoExportMetadata struct {
	SourceInstanceKey string
	CapturedAt        time.Time
}

type haeExport struct {
	Data haeData `json:"data"`
}

type haeData struct {
	Metrics  []haeMetric  `json:"metrics"`
	Workouts []haeWorkout `json:"workouts"`
}

type haeMetric struct {
	Name  string           `json:"name"`
	Units string           `json:"units"`
	Data  []map[string]any `json:"data"`
}

type haeQuantity struct {
	Qty   float64 `json:"qty"`
	Units string  `json:"units"`
}

type haeHeartRateSummary struct {
	Min *haeQuantity `json:"min"`
	Avg *haeQuantity `json:"avg"`
	Max *haeQuantity `json:"max"`
}

type haeHeartRatePoint struct {
	Date   string  `json:"date"`
	Min    float64 `json:"Min"`
	Avg    float64 `json:"Avg"`
	Max    float64 `json:"Max"`
	Units  string  `json:"units"`
	Source string  `json:"source"`
}

type haeRoutePoint struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	Altitude  float64 `json:"altitude"`
	Speed     float64 `json:"speed"`
	Timestamp string  `json:"timestamp"`
}

type haeWorkout struct {
	ID                 string               `json:"id"`
	Name               string               `json:"name"`
	Start              string               `json:"start"`
	End                string               `json:"end"`
	Duration           float64              `json:"duration"`
	Distance           *haeQuantity         `json:"distance"`
	ActiveEnergyBurned *haeQuantity         `json:"activeEnergyBurned"`
	TotalEnergy        *haeQuantity         `json:"totalEnergy"`
	HeartRate          *haeHeartRateSummary `json:"heartRate"`
	HeartRateData      []haeHeartRatePoint  `json:"heartRateData"`
	Route              []haeRoutePoint      `json:"route"`
}

func parseHaeTime(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}, errors.New("empty timestamp")
	}
	t, err := time.Parse(haeTimeLayout, s)
	if err != nil {
		return time.Time{}, fmt.Errorf("timestamp %q is not Format v2 (yyyy-MM-dd HH:mm:ss Z)", s)
	}
	return t, nil
}

// parseOptionalHaeTime parses a timestamp that is allowed to be absent.
// HAE emits inBedStart/inBedEnd on summarized nights, but older payloads
// and segment-only entries omit them; a missing value is not an error.
func parseOptionalHaeTime(s string) (time.Time, bool) {
	t, err := parseHaeTime(s)
	if err != nil {
		return time.Time{}, false
	}
	return t, true
}

func ValidateHealthAutoExport(body []byte) (HealthAutoExportMetadata, error) {
	decoder := json.NewDecoder(bytes.NewReader(body))
	var export haeExport
	if err := decoder.Decode(&export); err != nil {
		return HealthAutoExportMetadata{}, fmt.Errorf("invalid Health Auto Export JSON: %w", err)
	}

	if export.Data.Metrics == nil && export.Data.Workouts == nil {
		return HealthAutoExportMetadata{}, errors.New("health auto export payload must contain data.metrics or data.workouts")
	}
	for i, metric := range export.Data.Metrics {
		if metric.Name == "" {
			return HealthAutoExportMetadata{}, fmt.Errorf("data.metrics[%d] has no name", i)
		}
	}
	// Format v2 always gives a workout an id; Version 1 does not.
	for i, workout := range export.Data.Workouts {
		if workout.ID == "" {
			return HealthAutoExportMetadata{}, fmt.Errorf("data.workouts[%d] has no id; only Health Auto Export Format v2 is supported", i)
		}
		if _, err := parseHaeTime(workout.Start); err != nil {
			return HealthAutoExportMetadata{}, fmt.Errorf("data.workouts[%d].start: %w", i, err)
		}
	}

	return HealthAutoExportMetadata{
		SourceInstanceKey: DefaultHealthAutoExportInstance,
		CapturedAt:        time.Now().UTC(),
	}, nil
}

// HealthAutoExportInstance is the source instance for uploads authenticated
// by the named intake credential, so each device keeps its own provenance.
func HealthAutoExportInstance(credentialName string) string {
	return healthAutoExportInstancePrefix + credentialName
}

// ParseHealthAutoExport parses a Format v2 payload. loc is the effective
// timezone that labels the coverage window; daily facts keep their device-local day.
func ParseHealthAutoExport(path, rawHash string, loc *time.Location) (provider.ImportBatch, error) {
	body, err := os.ReadFile(path)
	if err != nil {
		return provider.ImportBatch{}, err
	}

	var export haeExport
	if err := json.Unmarshal(body, &export); err != nil {
		return provider.ImportBatch{}, fmt.Errorf("decode Health Auto Export: %w", err)
	}

	batch := provider.ImportBatch{
		Activities: make([]observations.Activity, 0, len(export.Data.Workouts)),
		Sleep:      make([]observations.Sleep, 0),
		Daily: provider.DailyObservations{
			Summaries: make([]observations.DailySummary, 0),
			Metrics:   make([]observations.DailyMetric, 0),
		},
		Coverage: make([]provider.CoverageAssertion, 0),
	}

	var (
		minObserved time.Time
		maxObserved time.Time
		hasObserved bool
		// observed records the payload's metric inventory; unsupported records
		// the points Iroha drops, so coverage never hides what was sent.
		observedMetrics    = map[string]int{}
		unsupported        = map[string]int{}
		dailySummaries     = map[string]observations.DailySummary{}
		dailySummaryPoints = map[string]map[string]int{}
	)

	// markObserved widens the window to the whole device-local day containing t,
	// so a day summary stamped at its device midnight covers all 24 hours.
	markObserved := func(t time.Time) {
		if t.IsZero() {
			return
		}
		dayStart, dayEnd := dayBounds(t)
		if !hasObserved {
			minObserved = dayStart
			maxObserved = dayEnd
			hasObserved = true
			return
		}
		if dayStart.Before(minObserved) {
			minObserved = dayStart
		}
		if dayEnd.After(maxObserved) {
			maxObserved = dayEnd
		}
	}

	// 1. Process Metrics
	for _, metric := range export.Data.Metrics {
		observedMetrics[metric.Name] += len(metric.Data)
		if metric.Name == "sleep_analysis" {
			sleepSessions, sleepMin, sleepMax, err := parseHaeSleep(metric)
			if err != nil {
				return provider.ImportBatch{}, err
			}
			batch.Sleep = append(batch.Sleep, sleepSessions...)
			markObserved(sleepMin)
			markObserved(sleepMax)
			continue
		}

		if summaryKind := mapHaeSummaryMetricName(metric.Name); summaryKind != "" {
			for i, point := range metric.Data {
				date, _ := point["date"].(string)
				t, err := parseHaeTime(date)
				if err != nil {
					return provider.ImportBatch{}, fmt.Errorf("metric %s[%d]: %w", metric.Name, i, err)
				}
				value, ok := getFloat(point, "qty")
				if !ok {
					value, ok = getFloat(point, "value")
				}
				if !ok {
					value = 0
				}
				value, err = normalizeHaeSummaryValue(metric.Name, metric.Units, value)
				if err != nil {
					return provider.ImportBatch{}, fmt.Errorf("metric %s: %w", metric.Name, err)
				}
				dayKey := t.Format("2006-01-02")
				points := dailySummaryPoints[dayKey]
				if points == nil {
					points = map[string]int{}
					dailySummaryPoints[dayKey] = points
				}
				points[metric.Name]++
				summary, ok := dailySummaries[dayKey]
				if !ok {
					summary = observations.DailySummary{
						Day:    time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC),
						Source: KindHealthAutoExport,
					}
				}
				switch summaryKind {
				case "move":
					summary.MoveKcal += value
				case "exercise":
					summary.ExerciseMin += value
				case "stand":
					summary.StandHours += value
				}
				dailySummaries[dayKey] = summary
				markObserved(t)
			}
			continue
		}

		if canonical, _, _ := mapHaeMetricName(metric.Name); canonical == "" {
			unsupported[metric.Name] += len(metric.Data)
			// Best effort: the days still count as observed so the drop is
			// reported even when nothing else in the upload is supported.
			for _, pt := range metric.Data {
				if date, _ := pt["date"].(string); date != "" {
					if t, err := parseHaeTime(date); err == nil {
						markObserved(t)
					}
				}
			}
			continue
		}
		dailyMetrics, metricMin, metricMax, err := parseHaeDailyMetric(metric)
		if err != nil {
			return provider.ImportBatch{}, err
		}
		batch.Daily.Metrics = append(batch.Daily.Metrics, dailyMetrics...)
		markObserved(metricMin)
		markObserved(metricMax)
	}

	// 2. Process Workouts
	for _, workout := range export.Data.Workouts {
		activity, err := parseHaeWorkout(workout, rawHash)
		if err != nil {
			return provider.ImportBatch{}, err
		}
		batch.Activities = append(batch.Activities, activity)
		markObserved(activity.StartedAt)
		if activity.EndedAt != nil {
			markObserved(*activity.EndedAt)
		}
	}

	// HAE sends no point for a metric with no samples that day, so a day with
	// move and stand but no exercise minutes has two points. The day still had a
	// ring: emit it and record which ring values the payload omitted, so the
	// import keeps whatever is already stored for the omitted metric instead of
	// writing zero over it.
	days := make([]string, 0, len(dailySummaries))
	for day := range dailySummaries {
		days = append(days, day)
	}
	sort.Strings(days)
	for _, day := range days {
		points := dailySummaryPoints[day]
		summary := dailySummaries[day]
		summary.Missing = observations.RingMetricsMissing{
			Move:     points["active_energy"] == 0,
			Exercise: points["apple_exercise_time"] == 0,
			Stand:    points["apple_stand_hour"] == 0,
		}
		batch.Daily.Summaries = append(batch.Daily.Summaries, summary)
	}

	// 3. Compute Bounded Coverage Assertion
	if hasObserved {
		fromDay, _ := dayBounds(minObserved.In(loc))
		toDay := maxObserved.In(loc)
		if start, end := dayBounds(toDay); !toDay.Equal(start) {
			toDay = end
		}

		completeness := "unknown"
		if len(unsupported) > 0 {
			completeness = "partial"
		}
		scopeValues := map[string]any{"observed_metrics": observedMetrics}
		if len(unsupported) > 0 {
			scopeValues["unsupported_metrics"] = unsupported
		}
		encodedScope, err := json.Marshal(scopeValues)
		if err != nil {
			return provider.ImportBatch{}, fmt.Errorf("encode Health Auto Export metric inventory: %w", err)
		}
		batch.Coverage = append(batch.Coverage, provider.CoverageAssertion{
			Category:      "health",
			ScopeJSON:     encodedScope,
			From:          fromDay,
			To:            toDay,
			Timezone:      loc.String(),
			IngestionMode: "bounded_replacement",
			Completeness:  completeness,
		})
	}

	return batch, nil
}

// dayBounds returns the calendar day containing t in t's own location.
func dayBounds(t time.Time) (time.Time, time.Time) {
	start := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location())
	return start, start.AddDate(0, 0, 1)
}

func getFloat(m map[string]any, key string) (float64, bool) {
	v, ok := m[key]
	if !ok {
		return 0, false
	}
	switch n := v.(type) {
	case float64:
		return n, true
	case int:
		return float64(n), true
	case int64:
		return float64(n), true
	default:
		return 0, false
	}
}
