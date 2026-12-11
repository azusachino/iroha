// Workout parsing, statistics, laps and route attachment.
package parsers

import (
	"archive/zip"
	"encoding/xml"
	"io"
	"math"
	"sort"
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
	activity.Laps = deriveWorkoutLaps(workout)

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

// deriveWorkoutLaps derives laps from the workout's lap-delimiting
// WorkoutEvents, each read as the interval it covers.
//
// Interpretation: a HealthKit HKWorkoutEventTypeLap/Segment event's `date` is
// the interval's START, and its `duration` its length, so the event covers
// [date, date+duration). Events with a zero, negative or unparseable duration
// are dropped: the watch also writes a terminal event at the workout's end
// whose duration is zero, and reading that as a lap was what produced the
// zero-length laps in the v0.7.0-rc5 report. Marker/Pause/Resume events never
// contribute laps. Workouts with no qualifying events produce no laps (nil).
//
// A watch frequently writes more than one split series into the same event
// list (kilometers and miles, interleaved), so the intervals are sorted by
// start and partitioned into chains where each interval begins where the
// previous one ended (within lapChainTolerance). One chain is then chosen as
// the lap series: the longest chain, which is the finer unit, so kilometers
// win over miles; on a tie the chain whose first interval starts earliest,
// which for the two series starting together is the one the export lists
// first. Event MetadataEntry is deliberately not decoded: no real sample in
// the repository shows the key that would name the unit outright.
func deriveWorkoutLaps(workout appleWorkout) []ActivityLap {
	series := selectSplitSeries(lapIntervals(workout.Events))
	if len(series) == 0 {
		return nil
	}

	laps := make([]ActivityLap, 0, len(series))
	for i, interval := range series {
		start := interval.start
		end := interval.end
		durationS := int(end.Sub(start).Seconds())
		laps = append(laps, ActivityLap{
			LapNo:     i + 1,
			StartTs:   &start,
			EndTs:     &end,
			DurationS: &durationS,
		})
	}
	return laps
}

// lapChainTolerance is how far a split interval's start may sit from the
// previous interval's end and still count as the next split of the same
// series. HealthKit writes split lengths as fractional minutes that convert
// to whole seconds with a sub-second loss, so one series drifts slightly
// against itself.
const lapChainTolerance = 2 * time.Second

// lapInterval is one lap or split event read as the half-open time span it
// covers.
type lapInterval struct {
	start time.Time
	end   time.Time
}

// lapIntervals converts the workout's Lap events into intervals, falling back
// to its Segment events when none of the Lap events yields a usable interval.
func lapIntervals(events []appleWorkoutEvent) []lapInterval {
	if intervals := eventIntervals(events, "HKWorkoutEventTypeLap"); len(intervals) > 0 {
		return intervals
	}
	return eventIntervals(events, "HKWorkoutEventTypeSegment")
}

// eventIntervals reads every event of one type as [date, date+duration),
// dropping the ones whose date or duration cannot be used.
func eventIntervals(events []appleWorkoutEvent, eventType string) []lapInterval {
	intervals := make([]lapInterval, 0, len(events))
	for _, event := range events {
		if event.Type != eventType {
			continue
		}
		start, err := parseAppleTime(event.Date)
		if err != nil {
			continue
		}
		durationS := parseDurationSeconds(event.Duration, event.DurationUnit)
		if durationS == nil || *durationS <= 0 {
			continue
		}
		intervals = append(intervals, lapInterval{
			start: start,
			end:   start.Add(time.Duration(*durationS) * time.Second),
		})
	}
	return intervals
}

// selectSplitSeries partitions the intervals into chains of consecutive
// splits by start time and returns the chain that represents the split
// series: the longest, and on a tie the one that starts first (see
// deriveWorkoutLaps).
func selectSplitSeries(intervals []lapInterval) []lapInterval {
	if len(intervals) == 0 {
		return nil
	}

	sorted := make([]lapInterval, len(intervals))
	copy(sorted, intervals)
	// Stable, so two series that start on the same timestamp keep the order
	// the export listed them in and the tie-break below is deterministic.
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].start.Before(sorted[j].start) })

	var chains [][]lapInterval
	for _, interval := range sorted {
		joined := false
		for i := range chains {
			last := chains[i][len(chains[i])-1]
			if !interval.start.Before(last.end) && interval.start.Sub(last.end) <= lapChainTolerance {
				chains[i] = append(chains[i], interval)
				joined = true
				break
			}
		}
		if !joined {
			chains = append(chains, []lapInterval{interval})
		}
	}

	best := chains[0]
	for _, chain := range chains[1:] {
		switch {
		case len(chain) > len(best):
			best = chain
		case len(chain) == len(best) && chain[0].start.Before(best[0].start):
			best = chain
		}
	}
	return best
}

// stableWorkoutSourceKey builds an identity for an Apple Health workout that
// is stable ACROSS full-export re-exports of the same underlying workout.
// It deliberately does NOT include the export zip's sha256 (that changes on
// every export even when the workout itself hasn't). It combines the
// workout's source name, a normalized device fingerprint (see
// stableDeviceKey), activity type, start/end timestamps and duration -
// fields that together uniquely and durably identify a single workout
// recorded by a single device.
