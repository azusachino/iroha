// Daily metrics from a Health Auto Export payload.
package parsers

import (
	"fmt"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
)

// normalizeHaeUnit canonicalizes Health Auto Export unit spellings onto the
// spelling shared with the Apple Health export parser (DailyMetricVO2MaxUnit),
// so one metric cannot produce two unit series in the daily metrics store.
// Only aliases of identical magnitude are folded; scale conversions stay in
// the callers.
func normalizeHaeUnit(canonicalMetric, unit string) string {
	if canonicalMetric != DailyMetricVO2Max {
		return unit
	}
	switch strings.ToLower(strings.TrimSpace(unit)) {
	case "ml/(kg·min)", "ml/(kg*min)", "ml/kg_min", "ml/kg·min", "ml/kg/min":
		return DailyMetricVO2MaxUnit
	}
	return unit
}

func parseHaeDailyMetric(metric haeMetric) ([]observations.DailyMetric, time.Time, time.Time, error) {
	var (
		results []observations.DailyMetric
		minTime time.Time
		maxTime time.Time
	)

	canonicalMetric, defaultUnit, isCumulative := mapHaeMetricName(metric.Name)
	if canonicalMetric == "" {
		return nil, minTime, maxTime, nil
	}

	unit := metric.Units
	if unit == "" {
		unit = defaultUnit
	}
	if unit == "" {
		unit = "count"
	}
	scale := 1.0
	if canonicalMetric == DailyMetricDistanceKM {
		switch strings.ToLower(unit) {
		case "mi", "miles":
			scale = 1.60934
		case "m":
			scale = 0.001
		}
		unit = "km"
	}
	unit = normalizeHaeUnit(canonicalMetric, unit)

	trackTime := func(t time.Time) {
		if t.IsZero() {
			return
		}
		if minTime.IsZero() || t.Before(minTime) {
			minTime = t
		}
		if maxTime.IsZero() || t.After(maxTime) {
			maxTime = t
		}
	}

	// Group points by calendar day (YYYY-MM-DD)
	dailyValues := make(map[string]float64)
	dailyCounts := make(map[string]int)
	dayDates := make(map[string]time.Time)

	for _, pt := range metric.Data {
		dateStr, _ := pt["date"].(string)
		t, err := parseHaeTime(dateStr)
		if err != nil {
			return nil, minTime, maxTime, fmt.Errorf("metric %s: %w", metric.Name, err)
		}
		trackTime(t)

		dayKey := t.Format("2006-01-02")
		dayDates[dayKey] = time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)

		val, ok := getFloat(pt, "qty")
		if !ok {
			val, ok = getFloat(pt, "Avg")
		}
		if !ok {
			val, _ = getFloat(pt, "value")
		}

		val *= scale

		if isCumulative {
			dailyValues[dayKey] += val
		} else {
			// gauge/point: running average
			dailyValues[dayKey] += val
			dailyCounts[dayKey]++
		}
	}

	for dayKey, val := range dailyValues {
		finalVal := val
		if !isCumulative && dailyCounts[dayKey] > 1 {
			finalVal = val / float64(dailyCounts[dayKey])
		}
		results = append(results, observations.DailyMetric{
			Day:    dayDates[dayKey],
			Metric: canonicalMetric,
			Value:  finalVal,
			Unit:   unit,
			Source: KindHealthAutoExport,
		})
	}

	return results, minTime, maxTime, nil
}

func mapHaeSummaryMetricName(name string) string {
	switch name {
	case "active_energy":
		return "move"
	case "apple_exercise_time":
		return "exercise"
	case "apple_stand_hour":
		return "stand"
	default:
		return ""
	}
}

func normalizeHaeSummaryValue(name, units string, value float64) (float64, error) {
	switch name {
	case "active_energy":
		switch strings.ToLower(units) {
		case "", "kcal":
			return value, nil
		case "kj":
			return value / kilojoulesPerKilocalorie, nil
		default:
			return 0, fmt.Errorf("unsupported energy unit %q", units)
		}
	case "apple_exercise_time":
		switch strings.ToLower(units) {
		case "", "min", "minute", "minutes":
			return value, nil
		case "s", "sec", "second", "seconds":
			return value / 60, nil
		default:
			return 0, fmt.Errorf("unsupported exercise-time unit %q", units)
		}
	case "apple_stand_hour":
		switch strings.ToLower(units) {
		case "", "count", "h", "hr", "hour", "hours":
			return value, nil
		default:
			return 0, fmt.Errorf("unsupported stand-hour unit %q", units)
		}
	default:
		return 0, fmt.Errorf("unsupported summary metric %q", name)
	}
}

func mapHaeMetricName(name string) (metric string, defaultUnit string, isCumulative bool) {
	switch name {
	case "step_count", "steps":
		return DailyMetricSteps, "count", true
	case "walking_running_distance", "distance":
		return DailyMetricDistanceKM, "km", true
	case "flights_climbed":
		return DailyMetricFlights, "count", true
	case "resting_heart_rate":
		return DailyMetricRestingHR, "bpm", false
	case "walking_heart_rate_average":
		return DailyMetricWalkingHR, "bpm", false
	case "heart_rate_variability_sdnn":
		return DailyMetricHRVSDNN, "ms", false
	case "vo2_max":
		return DailyMetricVO2Max, DailyMetricVO2MaxUnit, false
	case "body_mass":
		return DailyMetricBodyMassKG, "kg", false
	case "oxygen_saturation", "blood_oxygen_saturation":
		return DailyMetricSpO2Avg, "percent", false
	case "respiratory_rate":
		return DailyMetricRespiratoryRate, "count/min", false
	default:
		return "", "", false
	}
}
