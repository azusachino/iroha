// Workout lap derivation from the workout's lap-delimiting events.
package parsers

import (
	"sort"
	"time"
)

// deriveWorkoutLaps derives laps from the workout's lap-delimiting
// WorkoutEvents, each read as the interval it covers.
//
// Interpretation: a HealthKit HKWorkoutEventTypeLap/Segment event's `date` is
// the interval's START, and its `duration` its length, so the event covers
// [date, date+duration). Events with a zero, negative or unparseable duration
// are dropped: the watch also writes a terminal event at the workout's end
// whose duration is zero, and reading that as a lap was what produced the
// zero-length laps in the v0.7.0-rc5 report. Duration is optional in older
// exports, so when none of the selected events carries a usable duration the
// end-marker reading applies instead: lap K spans [previous boundary, event K's
// date], the first boundary being the workout's start, and a repeated boundary
// is dropped as a zero-length lap. A mixed list keeps the interval reading for
// the events that have a duration and drops the rest. Marker/Pause/Resume
// events never contribute laps. Workouts with no qualifying events produce no
// laps (nil).
//
// A watch frequently writes more than one split series into the same event
// list (kilometers and miles, interleaved), so the intervals are sorted by
// start and partitioned into chains: each interval joins the chain whose end
// is the latest end at or before its own start (within lapChainTolerance), so
// a pause that leaves a gap in one series does not break that series in two;
// with no such chain it starts a new one. One chain is then chosen as the lap
// series: the chain with the most intervals, which is the finer unit, so
// kilometers win over miles; on a tie the chain whose first interval starts
// earliest, which for the two series starting together is the one the export
// lists first. Event MetadataEntry is deliberately not decoded: no real sample
// in the repository shows the key that would name the unit outright.
func deriveWorkoutLaps(workout appleWorkout) []ActivityLap {
	series := selectSplitSeries(lapIntervals(workout))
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

// lapChainTolerance is how late a split interval may start after the end of
// the nearest interval before it and still count as the next split of the same
// series. HealthKit writes split lengths as fractional minutes that convert to
// whole seconds with a sub-second loss, so one series drifts slightly against
// itself.
const lapChainTolerance = 2 * time.Second

// lapEventTypeLap and lapEventTypeSegment are HealthKit's two lap-delimiting
// workout event types.
const (
	lapEventTypeLap     = "HKWorkoutEventTypeLap"
	lapEventTypeSegment = "HKWorkoutEventTypeSegment"
)

// lapInterval is one lap or split event read as the half-open time span it
// covers.
type lapInterval struct {
	start time.Time
	end   time.Time
}

// lapIntervals converts the workout's Lap events into intervals, falling back
// to its Segment events when none of the Lap events yields a usable interval.
// The workout's own start is the first end-marker boundary (see
// eventIntervals).
func lapIntervals(workout appleWorkout) []lapInterval {
	start, err := parseAppleTime(workout.StartDate)
	if err != nil {
		return nil
	}
	if intervals := eventIntervals(workout.Events, lapEventTypeLap, start); len(intervals) > 0 {
		return intervals
	}
	return eventIntervals(workout.Events, lapEventTypeSegment, start)
}

// lapBoundary is one lap-delimiting event: its date, plus its duration when the
// export wrote a usable one.
type lapBoundary struct {
	date      time.Time
	durationS *int
}

// eventIntervals reads every event of one type as the interval it covers.
//
// The faithful reading is [date, date+duration): the event's date starts the
// split. Older exports write no duration at all, so when none of the selected
// events has a usable one the boundaries are read the previous way instead, lap
// K ending at event K's date and starting at the previous boundary (see
// endMarkerIntervals). When only some have a duration, the interval reading
// applies to those and the remaining events are dropped.
func eventIntervals(events []appleWorkoutEvent, eventType string, workoutStart time.Time) []lapInterval {
	boundaries := make([]lapBoundary, 0, len(events))
	withDuration := false
	for _, event := range events {
		if event.Type != eventType {
			continue
		}
		date, err := parseAppleTime(event.Date)
		if err != nil {
			continue
		}
		boundary := lapBoundary{date: date}
		if durationS := parseDurationSeconds(event.Duration, event.DurationUnit); durationS != nil && *durationS > 0 {
			boundary.durationS = durationS
			withDuration = true
		}
		boundaries = append(boundaries, boundary)
	}

	if !withDuration {
		return endMarkerIntervals(boundaries, workoutStart)
	}

	intervals := make([]lapInterval, 0, len(boundaries))
	for _, boundary := range boundaries {
		if boundary.durationS == nil {
			continue
		}
		intervals = append(intervals, lapInterval{
			start: boundary.date,
			end:   boundary.date.Add(time.Duration(*boundary.durationS) * time.Second),
		})
	}
	return intervals
}

// endMarkerIntervals reads each boundary as the END of the lap it closes: lap K
// spans [previous boundary, boundary K's date], and the workout's start
// precedes the first one. A boundary that does not advance past the previous
// one would produce a zero-length lap, so it is dropped. Intervals are returned
// in document order; selectSplitSeries sorts them.
func endMarkerIntervals(boundaries []lapBoundary, workoutStart time.Time) []lapInterval {
	intervals := make([]lapInterval, 0, len(boundaries))
	previous := workoutStart
	for _, boundary := range boundaries {
		if !boundary.date.After(previous) {
			continue
		}
		intervals = append(intervals, lapInterval{start: previous, end: boundary.date})
		previous = boundary.date
	}
	return intervals
}

// selectSplitSeries partitions the intervals into chains of splits by start
// time and returns the chain that represents the split series: the one with the
// most intervals, and on a tie the one that starts first (see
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
		// The series an interval belongs to is the one whose last split ends
		// closest before it: a pause only widens that distance, while the
		// other series keeps running past the interval's start.
		target := -1
		var targetEnd time.Time
		for i := range chains {
			end := chains[i][len(chains[i])-1].end
			if end.After(interval.start.Add(lapChainTolerance)) {
				continue
			}
			if target < 0 || end.After(targetEnd) {
				target = i
				targetEnd = end
			}
		}
		if target < 0 {
			chains = append(chains, []lapInterval{interval})
			continue
		}
		chains[target] = append(chains[target], interval)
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
