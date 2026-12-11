// Workout parsing, statistics, laps and route attachment.
package parsers

import (
	"archive/zip"
	"encoding/xml"
	"io"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
)

func parseAppleWorkoutsRaw(file *zip.File) ([]appleWorkout, error) {
	opened, err := file.Open()
	if err != nil {
		return nil, err
	}
	defer func() { _ = opened.Close() }()

	return decodeAppleWorkoutsRaw(opened)
}

// attachWorkoutRoute locates the zip entry referenced by the workout's
// WorkoutRoute/FileReference (if any), parses its track points, and attaches
// them to activity.RoutePoints. Workouts without a route, or whose
// referenced gpx entry is missing from the zip, are left with empty
// RoutePoints - this must never fail the overall import.
func attachWorkoutRoute(activity *ActivityObservation, workout appleWorkout, reader *zip.ReadCloser) {
	if workout.WorkoutRoute == nil || workout.WorkoutRoute.FileReference == nil {
		return
	}
	refPath := workout.WorkoutRoute.FileReference.Path
	if refPath == "" {
		return
	}

	routeFile := findRouteZipFile(reader.File, refPath)
	if routeFile == nil {
		return
	}

	opened, err := routeFile.Open()
	if err != nil {
		return
	}
	defer func() { _ = opened.Close() }()

	points, err := parseGPXPoints(opened)
	if err != nil {
		return
	}
	activity.RoutePoints = points
}

// findRouteZipFile matches a WorkoutRoute FileReference path (which carries
// a leading slash, e.g. "/workout-routes/route_x.gpx") against the zip's
// entries by suffix, so it works regardless of the export directory prefix
// (e.g. "apple_health_export/workout-routes/route_x.gpx").
func findRouteZipFile(files []*zip.File, refPath string) *zip.File {
	trimmed := strings.TrimPrefix(refPath, "/")
	if trimmed == "" {
		return nil
	}
	for _, file := range files {
		if strings.HasSuffix(file.Name, trimmed) {
			return file
		}
	}
	return nil
}

// decodeAppleWorkouts streams through an export.xml document, decoding each
// <Workout> element's full subtree while skipping everything else (notably
// the potentially millions of sibling <Record> elements). It must remain
// streaming rather than reading the whole document into memory.
func decodeAppleWorkouts(r io.Reader) ([]ActivityObservation, error) {
	workouts, err := decodeAppleWorkoutsRaw(r)
	if err != nil {
		return nil, err
	}

	var activities []ActivityObservation
	for _, workout := range workouts {
		activity, ok := workoutToActivity(workout)
		if ok {
			activities = append(activities, activity)
		}
	}
	return activities, nil
}

// decodeAppleWorkoutsRaw performs the streaming token walk over an
// export.xml document and returns the decoded appleWorkout structs
// (including their nested subtrees) without converting them to
// ActivityObservation. Exposed separately so tests can assert on the captured
// nested data directly.
func decodeAppleWorkoutsRaw(r io.Reader) ([]appleWorkout, error) {
	decoder := xml.NewDecoder(r)
	var workouts []appleWorkout
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}

		start, ok := token.(xml.StartElement)
		if !ok || start.Name.Local != "Workout" {
			continue
		}

		var workout appleWorkout
		if err := decoder.DecodeElement(&workout, &start); err != nil {
			return nil, err
		}
		workouts = append(workouts, workout)
	}
	return workouts, nil
}

func workoutToActivity(workout appleWorkout) (ActivityObservation, bool) {
	startedAt, err := parseAppleTime(workout.StartDate)
	if err != nil {
		return ActivityObservation{}, false
	}
	var endedAt *time.Time
	if parsed, err := parseAppleTime(workout.EndDate); err == nil {
		endedAt = &parsed
	}

	durationS := parseDurationSeconds(workout.Duration, workout.DurationUnit)
	distanceM := parseDistanceMeters(workout.TotalDistance, workout.TotalDistanceUnit)
	externalID := stableWorkoutSourceKey(workout)
	contentHash := workoutContentHash(workout)

	sportType, title, titleOrigin := resolveProviderActivity(workout.WorkoutActivityType, i18n.ActivityContext{
		Provider:   appleHealthProvider,
		SourceKind: KindAppleHealthExport,
		Indoor:     workoutIndoorMetadata(workout),
		HasRoute:   hasDeclaredWorkoutRoute(workout),
		DistanceM:  distanceM,
	})

	activity := ActivityObservation{
		Provider:         appleHealthProvider,
		ExternalID:       externalID,
		SportType:        sportType,
		Title:            title,
		TitleOrigin:      titleOrigin,
		StartedAt:        startedAt,
		EndedAt:          endedAt,
		DistanceM:        distanceM,
		DurationS:        durationS,
		SourceKind:       KindAppleHealthExport,
		SourceActivityID: externalID,
		ContentHash:      contentHash,
	}

	applyWorkoutStatistics(&activity, workout.Statistics)
	activity.Laps = deriveWorkoutLaps(workout, startedAt)

	return activity, true
}

// applyWorkoutStatistics populates the workout-level summary fields
// (AvgHR/MaxHR/AvgPaceSPerKM, CaloriesKcal, and DistanceM when a more authoritative
// per-stat value is available) from the workout's WorkoutStatistics
// entries.
func applyWorkoutStatistics(activity *ActivityObservation, stats []appleWorkoutStatistic) {
	for _, stat := range stats {
		switch stat.Type {
		case "HKQuantityTypeIdentifierHeartRate":
			if avg, err := strconv.ParseFloat(stat.Average, 64); err == nil {
				rounded := int(math.Round(avg))
				activity.AvgHR = &rounded
			}
			if maxVal, err := strconv.ParseFloat(stat.Maximum, 64); err == nil {
				rounded := int(math.Round(maxVal))
				activity.MaxHR = &rounded
			}

		case "HKQuantityTypeIdentifierDistanceWalkingRunning",
			"HKQuantityTypeIdentifierDistanceCycling",
			"HKQuantityTypeIdentifierDistanceSwimming",
			"HKQuantityTypeIdentifierDistanceDownhillSnowSports":
			// The per-statistic distance is authoritative over the
			// workout-level totalDistance attribute when present.
			if distanceM := parseDistanceMeters(stat.Sum, stat.Unit); distanceM != nil {
				activity.DistanceM = distanceM
			}

		case "HKQuantityTypeIdentifierActiveEnergyBurned":
			if sumVal, err := strconv.ParseFloat(stat.Sum, 64); err == nil {
				activity.CaloriesKcal = &sumVal
			}
		}
	}

	if activity.DurationS != nil && activity.DistanceM != nil && *activity.DistanceM > 0 {
		pace := float64(*activity.DurationS) / (*activity.DistanceM / 1000.0)
		activity.AvgPaceSPerKM = &pace
	}
}

// deriveWorkoutLaps derives timing-only laps from the workout's
// lap-delimiting WorkoutEvents.
//
// Interpretation (a judgment call - flagged for review): HealthKit's
// HKWorkoutEventTypeLap/Segment events mark the *end* of a lap, not a
// standalone boundary. So for N such events, in chronological (document)
// order, this produces exactly N laps: lap K spans
// [boundary(K-1), event[K].Date], where boundary(0) is the workout's own
// StartDate. The workout's EndDate is NOT appended as a trailing boundary,
// so any tail after the last lap event (if the workout continued past its
// last recorded lap) is not represented as a lap. This mirrors how fitness
// devices commonly report "lap N completed at T" markers rather than
// separate start/end markers per lap.
//
// Only HKWorkoutEventTypeLap events are used when present; if the workout
// has none of those but has HKWorkoutEventTypeSegment events, those are
// used instead. Marker/Pause/Resume events never contribute lap
// boundaries. Workouts with no qualifying events produce no laps (nil).
func deriveWorkoutLaps(workout appleWorkout, startedAt time.Time) []ActivityLap {
	boundaryEvents := lapBoundaryEvents(workout.Events)
	if len(boundaryEvents) == 0 {
		return nil
	}

	var laps []ActivityLap
	prevBoundary := startedAt
	lapNo := 1
	for _, event := range boundaryEvents {
		eventDate, err := parseAppleTime(event.Date)
		if err != nil {
			// Guard against an unparseable date: skip this boundary
			// entirely rather than producing a bogus lap.
			continue
		}

		start := prevBoundary
		end := eventDate
		durationS := int(end.Sub(start).Seconds())
		laps = append(laps, ActivityLap{
			LapNo:     lapNo,
			StartTs:   &start,
			EndTs:     &end,
			DurationS: &durationS,
		})
		lapNo++
		prevBoundary = eventDate
	}

	return laps
}

// lapBoundaryEvents selects the WorkoutEvents that delimit laps:
// HKWorkoutEventTypeLap events if any are present, otherwise
// HKWorkoutEventTypeSegment events as a fallback. All other event types
// (Marker, Pause, Resume, ...) are ignored for lap purposes.
func lapBoundaryEvents(events []appleWorkoutEvent) []appleWorkoutEvent {
	var laps []appleWorkoutEvent
	var segments []appleWorkoutEvent
	for _, event := range events {
		switch event.Type {
		case "HKWorkoutEventTypeLap":
			laps = append(laps, event)
		case "HKWorkoutEventTypeSegment":
			segments = append(segments, event)
		}
	}
	if len(laps) > 0 {
		return laps
	}
	return segments
}

// stableWorkoutSourceKey builds an identity for an Apple Health workout that
// is stable ACROSS full-export re-exports of the same underlying workout.
// It deliberately does NOT include the export zip's sha256 (that changes on
// every export even when the workout itself hasn't). It combines the
// workout's source name, a normalized device fingerprint (see
// stableDeviceKey), activity type, start/end timestamps and duration -
// fields that together uniquely and durably identify a single workout
// recorded by a single device.
