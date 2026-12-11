package parsers

import (
	"archive/zip"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Indoor-vs-outdoor is not a HealthKit activity type: Apple carries it in
// HKMetadataKeyIndoorWorkout, which native exports spell "HKIndoorWorkout".
const (
	appleIndoorWorkoutMetadataKey      = "HKIndoorWorkout"
	appleIndoorWorkoutMetadataKeyAlias = "HKMetadataKeyIndoorWorkout"
)

type appleWorkout struct {
	WorkoutActivityType string `xml:"workoutActivityType,attr"`
	StartDate           string `xml:"startDate,attr"`
	EndDate             string `xml:"endDate,attr"`
	Duration            string `xml:"duration,attr"`
	DurationUnit        string `xml:"durationUnit,attr"`
	TotalDistance       string `xml:"totalDistance,attr"`
	TotalDistanceUnit   string `xml:"totalDistanceUnit,attr"`
	SourceName          string `xml:"sourceName,attr"`
	SourceVersion       string `xml:"sourceVersion,attr"`
	Device              string `xml:"device,attr"`

	WorkoutRoute    *appleWorkoutRoute      `xml:"WorkoutRoute"`
	Statistics      []appleWorkoutStatistic `xml:"WorkoutStatistics"`
	Events          []appleWorkoutEvent     `xml:"WorkoutEvent"`
	MetadataEntries []appleMetadataEntry    `xml:"MetadataEntry"`
}

type appleWorkoutRoute struct {
	FileReference   *appleFileReference  `xml:"FileReference"`
	MetadataEntries []appleMetadataEntry `xml:"MetadataEntry"`
}

// workoutIndoorMetadata reads HKMetadataKeyIndoorWorkout as tri-state evidence.
// Only "1" and "0" are meaningful; any other value is treated as absent so the
// taxonomy returns the family canonical instead of claiming a location.
func workoutIndoorMetadata(workout appleWorkout) *bool {
	for _, entry := range workout.MetadataEntries {
		key := strings.TrimSpace(entry.Key)
		if key != appleIndoorWorkoutMetadataKey && key != appleIndoorWorkoutMetadataKeyAlias {
			continue
		}
		switch strings.TrimSpace(entry.Value) {
		case "1":
			return boolPointer(true)
		case "0":
			return boolPointer(false)
		}
	}
	return nil
}

// hasDeclaredWorkoutRoute reports whether the export declares a route file for
// the workout. Route points are attached later (attachWorkoutRoute needs the zip
// reader), so the declared reference is the route evidence available while the
// activity is classified; HealthKit only writes WorkoutRoute for workouts it
// tracked with GPS.
func hasDeclaredWorkoutRoute(workout appleWorkout) bool {
	return workout.WorkoutRoute != nil && workout.WorkoutRoute.FileReference != nil
}

// boolPointer returns a pointer to a local copy of value.
func boolPointer(value bool) *bool {
	return &value
}

// floatPointer returns a pointer to a local copy of value.
func floatPointer(value float64) *float64 {
	return &value
}

// syncIdentifier returns the WorkoutRoute's HKMetadataKeySyncIdentifier
// metadata value, if present. This is a stable identity for the route
// distinct from the workout's own identity, used to detect route
// additions/changes/removals via the workout content hash.
func (route *appleWorkoutRoute) syncIdentifier() string {
	if route == nil {
		return ""
	}
	for _, entry := range route.MetadataEntries {
		if entry.Key == "HKMetadataKeySyncIdentifier" {
			return entry.Value
		}
	}
	return ""
}

type appleFileReference struct {
	Path string `xml:"path,attr"`
}

type appleWorkoutStatistic struct {
	Type      string `xml:"type,attr"`
	Sum       string `xml:"sum,attr"`
	Average   string `xml:"average,attr"`
	Maximum   string `xml:"maximum,attr"`
	Minimum   string `xml:"minimum,attr"`
	Unit      string `xml:"unit,attr"`
	StartDate string `xml:"startDate,attr"`
	EndDate   string `xml:"endDate,attr"`
}

type appleWorkoutEvent struct {
	Type         string `xml:"type,attr"`
	Date         string `xml:"date,attr"`
	Duration     string `xml:"duration,attr"`
	DurationUnit string `xml:"durationUnit,attr"`
}

type appleMetadataEntry struct {
	Key   string `xml:"key,attr"`
	Value string `xml:"value,attr"`
}

func ParseAppleHealthExport(path string, rawHash string) ([]ActivityObservation, error) {
	reader, err := zip.OpenReader(path)
	if err != nil {
		return nil, err
	}
	defer func() { _ = reader.Close() }()

	var activities []ActivityObservation
	for _, file := range reader.File {
		if !strings.HasSuffix(file.Name, "export.xml") {
			continue
		}

		workouts, err := parseAppleWorkoutsRaw(file)
		if err != nil {
			return nil, err
		}

		fileActivities := make([]ActivityObservation, 0, len(workouts))
		for _, workout := range workouts {
			activity, ok := workoutToActivity(workout)
			if !ok {
				continue
			}
			attachWorkoutRoute(&activity, workout, reader)
			fileActivities = append(fileActivities, activity)
		}

		// Pass 2: export.xml's document order is ExportDate, Me, the huge
		// <Record> block, THEN <Workout> elements - so records are seen
		// before workout windows exist. Re-open the same zip entry (do not
		// buffer the ~900MB file) and stream <Record> elements now that
		// fileActivities (and their windows) are known.
		//
		// buildWorkoutWindows takes pointers into fileActivities, so
		// nothing may be appended to fileActivities between here and where
		// it's copied into the outer activities slice below - an append
		// that grows past capacity would reallocate fileActivities' backing
		// array and silently orphan those pointers, losing any samplings
		// written through them.
		windows := buildWorkoutWindows(fileActivities)
		if len(windows) > 0 {
			samplingsFile, err := file.Open()
			if err != nil {
				return nil, err
			}
			err = decodeAppleSamplings(samplingsFile, windows)
			_ = samplingsFile.Close()
			if err != nil {
				return nil, err
			}
			// Lap distance and pace need the samples pass 2 just attached,
			// so they are derived here rather than in workoutToActivity.
			applyLapDistanceMetrics(fileActivities)
		}

		activities = append(activities, fileActivities...)
	}
	return activities, nil
}

// ParseAppleHealthSleep streams the sleep-analysis records from an Apple
// Health export and groups them into sessions. Sleep is intentionally parsed
// through its own path rather than being folded into ActivityObservation.
func ParseAppleHealthSleep(path string) ([]SleepObservation, error) {
	reader, err := zip.OpenReader(path)
	if err != nil {
		return nil, err
	}
	defer func() { _ = reader.Close() }()

	for _, file := range reader.File {
		if !strings.HasSuffix(file.Name, "export.xml") {
			continue
		}
		opened, err := file.Open()
		if err != nil {
			return nil, err
		}
		segments, decodeErr := decodeAppleSleepSegments(opened)
		_ = opened.Close()
		if decodeErr != nil {
			return nil, decodeErr
		}
		return sessionizeSleepSegments(segments, DefaultSleepSessionGap), nil
	}
	return nil, fmt.Errorf("apple health export.xml not found")
}

// ParseAppleHealthDailyActivity streams ActivitySummary rings and daily
// quantity records from an Apple Health export. Quantity records are retained
// only for the supported metrics and are deduplicated by source-priority
// interval union before being emitted as daily totals.
func ParseAppleHealthDailyActivity(path string) ([]DailySummaryObservation, []DailyMetricObservation, error) {
	reader, err := zip.OpenReader(path)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = reader.Close() }()

	for _, file := range reader.File {
		if !strings.HasSuffix(file.Name, "export.xml") {
			continue
		}
		opened, err := file.Open()
		if err != nil {
			return nil, nil, err
		}
		summaries, records, decodeErr := decodeAppleDailyActivity(opened)
		_ = opened.Close()
		if decodeErr != nil {
			return nil, nil, decodeErr
		}
		return summaries, rollupDailyMetrics(records), nil
	}
	return nil, nil, fmt.Errorf("apple health export.xml not found")
}

func parseAppleDate(value string) (time.Time, error) {
	if len(value) < len("2006-01-02") {
		return time.Time{}, fmt.Errorf("invalid Apple date %q", value)
	}
	return time.ParseInLocation("2006-01-02", value[:len("2006-01-02")], time.UTC)
}

// appleRecord decodes a single selected-type <Record> element. Only decoded
// once selectedRecordSamplingType has already confirmed the record's type
// attr is one we care about - unselected records are skipped via
// decoder.Skip() without ever being unmarshaled into this struct.
type appleRecord struct {
	Type       string `xml:"type,attr"`
	SourceName string `xml:"sourceName,attr"`
	Unit       string `xml:"unit,attr"`
	StartDate  string `xml:"startDate,attr"`
	EndDate    string `xml:"endDate,attr"`
	Value      string `xml:"value,attr"`
}

func parseAppleTime(value string) (time.Time, error) {
	return time.Parse("2006-01-02 15:04:05 -0700", value)
}

func parseDurationSeconds(value string, unit string) *int {
	parsed, err := strconv.ParseFloat(value, 64)
	if err != nil {
		return nil
	}
	switch unit {
	case "min":
		parsed *= 60
	case "hr":
		parsed *= 3600
	}
	seconds := int(parsed)
	return &seconds
}

func parseDistanceMeters(value string, unit string) *float64 {
	parsed, err := strconv.ParseFloat(value, 64)
	if err != nil {
		return nil
	}
	return floatPointer(distanceToMeters(parsed, unit))
}

// distanceToMeters converts a distance in the given Apple Health unit to
// meters. Units it does not know ("m", and any unit Apple starts writing
// later) are treated as already metric.
func distanceToMeters(value float64, unit string) float64 {
	switch unit {
	case "km":
		return value * 1000
	case "mi":
		return value * 1609.344
	}
	return value
}
