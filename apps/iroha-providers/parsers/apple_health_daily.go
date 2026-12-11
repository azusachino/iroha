// Daily rings and quantity-record rollups from an Apple Health export.
package parsers

import (
	"encoding/xml"
	"io"
	"sort"
	"strconv"
	"strings"
	"time"
)

type dailyActivityRecord struct {
	day       string
	metric    string
	unit      string
	value     float64
	startedAt time.Time
	endedAt   time.Time
	source    string
}

type dailyInterval struct {
	start  time.Time
	end    time.Time
	value  float64
	source string
}

var selectedDailyRecordTypes = map[string]string{
	"HKQuantityTypeIdentifierStepCount":                DailyMetricSteps,
	"HKQuantityTypeIdentifierDistanceWalkingRunning":   DailyMetricDistanceKM,
	"HKQuantityTypeIdentifierFlightsClimbed":           DailyMetricFlights,
	"HKQuantityTypeIdentifierRestingHeartRate":         DailyMetricRestingHR,
	"HKQuantityTypeIdentifierWalkingHeartRateAverage":  DailyMetricWalkingHR,
	"HKQuantityTypeIdentifierHeartRateVariabilitySDNN": DailyMetricHRVSDNN,
	"HKQuantityTypeIdentifierVO2Max":                   DailyMetricVO2Max,
	"HKQuantityTypeIdentifierBodyMass":                 DailyMetricBodyMassKG,
	"HKQuantityTypeIdentifierOxygenSaturation":         DailyMetricSpO2Avg,
	"HKQuantityTypeIdentifierRespiratoryRate":          DailyMetricRespiratoryRate,
}

func decodeAppleDailyActivity(r io.Reader) ([]DailySummaryObservation, []dailyActivityRecord, error) {
	decoder := xml.NewDecoder(r)
	summariesByDay := make(map[string]DailySummaryObservation)
	records := make([]dailyActivityRecord, 0)
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, nil, err
		}

		start, ok := token.(xml.StartElement)
		if !ok {
			continue
		}
		switch start.Name.Local {
		case "ActivitySummary":
			var summary appleActivitySummary
			if err := decoder.DecodeElement(&summary, &start); err != nil {
				return nil, nil, err
			}
			parsed, ok := parseDailySummary(summary)
			if ok {
				summariesByDay[parsed.Day.Format("2006-01-02")] = parsed
			}
		case "Record":
			metric, selected := selectedDailyMetric(start)
			if !selected {
				if err := decoder.Skip(); err != nil {
					return nil, nil, err
				}
				continue
			}
			var record appleRecord
			if err := decoder.DecodeElement(&record, &start); err != nil {
				return nil, nil, err
			}
			parsed, ok := parseDailyRecord(record, metric)
			if ok {
				records = append(records, parsed)
			}
		}
	}

	days := make([]string, 0, len(summariesByDay))
	for day := range summariesByDay {
		days = append(days, day)
	}
	sort.Strings(days)
	summaries := make([]DailySummaryObservation, 0, len(days))
	for _, day := range days {
		summaries = append(summaries, summariesByDay[day])
	}
	return summaries, records, nil
}

type appleActivitySummary struct {
	DateComponents  string `xml:"dateComponents,attr"`
	MoveKcal        string `xml:"activeEnergyBurned,attr"`
	MoveGoalKcal    string `xml:"activeEnergyBurnedGoal,attr"`
	ExerciseMin     string `xml:"appleExerciseTime,attr"`
	ExerciseGoalMin string `xml:"appleExerciseTimeGoal,attr"`
	StandHours      string `xml:"appleStandHours,attr"`
	StandGoalHours  string `xml:"appleStandHoursGoal,attr"`
	Source          string `xml:"sourceName,attr"`
}

func parseDailySummary(summary appleActivitySummary) (DailySummaryObservation, bool) {
	day, err := parseAppleDate(summary.DateComponents)
	if err != nil {
		return DailySummaryObservation{}, false
	}
	parse := func(value string) float64 {
		parsed, _ := strconv.ParseFloat(value, 64)
		return parsed
	}
	source := summary.Source
	if source == "" {
		source = KindAppleHealthExport
	}
	return DailySummaryObservation{
		Day:             day,
		MoveKcal:        parse(summary.MoveKcal),
		MoveGoalKcal:    parse(summary.MoveGoalKcal),
		ExerciseMin:     parse(summary.ExerciseMin),
		ExerciseGoalMin: parse(summary.ExerciseGoalMin),
		StandHours:      parse(summary.StandHours),
		StandGoalHours:  parse(summary.StandGoalHours),
		Source:          source,
	}, true
}

func parseDailyRecord(record appleRecord, metric string) (dailyActivityRecord, bool) {
	startedAt, err := parseAppleTime(record.StartDate)
	if err != nil {
		return dailyActivityRecord{}, false
	}
	endedAt, err := parseAppleTime(record.EndDate)
	if err != nil || endedAt.Before(startedAt) {
		return dailyActivityRecord{}, false
	}
	value, err := strconv.ParseFloat(record.Value, 64)
	if err != nil {
		return dailyActivityRecord{}, false
	}
	if metric == DailyMetricDistanceKM && record.Unit == "mi" {
		value *= 1.609344
	}
	if metric == DailyMetricSpO2Avg && value <= 1 {
		value *= 100
	}
	day, err := parseAppleDate(record.StartDate)
	if err != nil {
		return dailyActivityRecord{}, false
	}
	unit := record.Unit
	switch metric {
	case DailyMetricDistanceKM:
		unit = "km"
	case DailyMetricSteps, DailyMetricFlights:
		unit = "count"
	case DailyMetricRestingHR, DailyMetricWalkingHR, DailyMetricRespiratoryRate:
		unit = "count/min"
	case DailyMetricHRVSDNN:
		unit = "ms"
	case DailyMetricVO2Max:
		unit = DailyMetricVO2MaxUnit
	case DailyMetricBodyMassKG:
		unit = "kg"
	case DailyMetricSpO2Avg:
		unit = "%"
	}
	return dailyActivityRecord{
		day:       day.Format("2006-01-02"),
		metric:    metric,
		unit:      unit,
		value:     value,
		startedAt: startedAt,
		endedAt:   endedAt,
		source:    record.SourceName,
	}, true
}

func selectedDailyMetric(start xml.StartElement) (string, bool) {
	for _, attr := range start.Attr {
		if attr.Name.Local == "type" {
			metric, ok := selectedDailyRecordTypes[attr.Value]
			return metric, ok
		}
	}
	return "", false
}

func rollupDailyMetrics(records []dailyActivityRecord) []DailyMetricObservation {
	byDayMetric := make(map[string][]dailyActivityRecord)
	for _, record := range records {
		key := record.day + "\x00" + record.metric
		byDayMetric[key] = append(byDayMetric[key], record)
	}
	keys := make([]string, 0, len(byDayMetric))
	for key := range byDayMetric {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	metrics := make([]DailyMetricObservation, 0, len(keys))
	for _, key := range keys {
		group := byDayMetric[key]
		sort.SliceStable(group, func(i, j int) bool {
			left, right := dailySourcePriority(group[i].source), dailySourcePriority(group[j].source)
			if left != right {
				return left > right
			}
			if !group[i].startedAt.Equal(group[j].startedAt) {
				return group[i].startedAt.Before(group[j].startedAt)
			}
			return group[i].endedAt.Before(group[j].endedAt)
		})
		if metricKind(group[0].metric) != dailyMetricCumulative {
			metrics = append(metrics, rollupPointMetric(group[0].day, group[0].metric, group[0].unit, group))
			if group[0].metric == DailyMetricSpO2Avg {
				metrics = append(metrics, rollupSpO2Min(group[0].day, group))
			}
			continue
		}
		accepted := make([]dailyInterval, 0, len(group))
		for _, record := range group {
			interval := dailyInterval{start: record.startedAt, end: record.endedAt, value: record.value, source: record.source}
			overlaps := false
			for _, existing := range accepted {
				if interval.start.Before(existing.end) && interval.end.After(existing.start) {
					overlaps = true
					break
				}
			}
			if !overlaps {
				accepted = append(accepted, interval)
			}
		}
		if len(accepted) == 0 {
			continue
		}
		day, _ := parseAppleDate(group[0].day)
		value := 0.0
		for _, interval := range accepted {
			value += interval.value
		}
		metrics = append(metrics, DailyMetricObservation{
			Day:    day,
			Metric: group[0].metric,
			Value:  value,
			Unit:   group[0].unit,
			Source: accepted[0].source,
		})
	}
	return metrics
}

type dailyMetricKind int

const (
	dailyMetricCumulative dailyMetricKind = iota
	dailyMetricLatest
	dailyMetricAverage
)

func metricKind(metric string) dailyMetricKind {
	switch metric {
	case DailyMetricHRVSDNN, DailyMetricRespiratoryRate:
		return dailyMetricAverage
	case DailyMetricRestingHR, DailyMetricWalkingHR, DailyMetricVO2Max, DailyMetricBodyMassKG:
		return dailyMetricLatest
	case DailyMetricSpO2Avg:
		return dailyMetricAverage
	default:
		return dailyMetricCumulative
	}
}

func rollupPointMetric(day, metric, unit string, records []dailyActivityRecord) DailyMetricObservation {
	sort.SliceStable(records, func(i, j int) bool {
		return records[i].endedAt.Before(records[j].endedAt)
	})
	value := records[len(records)-1].value
	if metricKind(metric) == dailyMetricAverage {
		value = 0
		for _, record := range records {
			value += record.value
		}
		value /= float64(len(records))
	}
	parsedDay, _ := parseAppleDate(day)
	return DailyMetricObservation{Day: parsedDay, Metric: metric, Value: value, Unit: unit, Source: records[len(records)-1].source}
}

func rollupSpO2Min(day string, records []dailyActivityRecord) DailyMetricObservation {
	minimum := records[0].value
	for _, record := range records[1:] {
		minimum = min(minimum, record.value)
	}
	parsedDay, _ := parseAppleDate(day)
	return DailyMetricObservation{Day: parsedDay, Metric: DailyMetricSpO2Min, Value: minimum, Unit: "%", Source: records[len(records)-1].source}
}

func dailySourcePriority(source string) int {
	source = strings.ToLower(source)
	switch {
	case strings.Contains(source, "watch"):
		return 2
	case strings.Contains(source, "iphone"):
		return 1
	default:
		return 0
	}
}
