// Pass-2 <Record> samplings associated with their owning workout.
package parsers

import (
	"encoding/xml"
	"io"
	"sort"
	"strconv"
	"time"
)

// selectedRecordTypes maps the HealthKit <Record type="..."> identifiers we
// capture as activity samplings to their sampling_type slug. Every other
// record type (steps, sleep, resting HR outside a workout, ...) is skipped
// without being decoded - this is the common case over ~2M records.
var selectedRecordTypes = map[string]string{
	"HKQuantityTypeIdentifierHeartRate":              "heart_rate",
	"HKQuantityTypeIdentifierRunningSpeed":           "running_speed",
	"HKQuantityTypeIdentifierRunningPower":           "running_power",
	"HKQuantityTypeIdentifierRunningStrideLength":    "stride_length",
	"HKQuantityTypeIdentifierDistanceWalkingRunning": samplingTypeDistance,
	"HKQuantityTypeIdentifierActiveEnergyBurned":     "active_energy",
}

// samplingTypeDistance is the sampling_type slug of the distance <Record>
// samples. It is shared by pass 2 and by the lap distance/pace derivation so
// the two cannot disagree on what a distance sample is.
const samplingTypeDistance = "distance"

// workoutWindow is a workout's [start, end] time span paired with a pointer
// into the activities slice it came from, used to associate pass-2 records
// back to the activity that will be persisted.
type workoutWindow struct {
	start    time.Time
	end      time.Time
	activity *ActivityObservation
}

// buildWorkoutWindows builds the sorted-by-start window list used to
// associate <Record> samples with their owning workout. Only activities with
// a valid EndedAt are included (an open-ended workout has no window to test
// against). Callers must not append to activities after calling this - see
// the caution at ParseAppleHealthExport's call site.
func buildWorkoutWindows(activities []ActivityObservation) []workoutWindow {
	windows := make([]workoutWindow, 0, len(activities))
	for i := range activities {
		if activities[i].EndedAt == nil {
			continue
		}
		windows = append(windows, workoutWindow{
			start:    activities[i].StartedAt,
			end:      *activities[i].EndedAt,
			activity: &activities[i],
		})
	}
	sort.Slice(windows, func(i, j int) bool { return windows[i].start.Before(windows[j].start) })
	return windows
}

// findOwningActivity binary-searches windows (which must be sorted by
// start) for the rightmost window whose start <= ts, then checks whether ts
// also falls at-or-before that window's end. Both endpoints are inclusive,
// so a record exactly on a workout's start or end boundary counts as
// inside. Returns nil if no window contains ts.
//
// If workout windows overlap (rare in practice), the rightmost
// start-matching window is used rather than searching earlier windows too -
// an accepted approximation per the task spec.
func findOwningActivity(windows []workoutWindow, ts time.Time) *ActivityObservation {
	idx := sort.Search(len(windows), func(i int) bool {
		return windows[i].start.After(ts)
	}) - 1
	if idx < 0 {
		return nil
	}
	w := windows[idx]
	if ts.Before(w.start) || ts.After(w.end) {
		return nil
	}
	return w.activity
}

// decodeAppleSamplings is pass 2 over export.xml: it streams top-level
// <Record> elements and, for each whose type is in selectedRecordTypes and
// whose startDate falls inside a workout window, appends a ActivitySampling
// to that window's activity (via the activity pointer captured in
// workoutWindow).
//
// This must stay cheap over ~2M records: the type attr is read directly off
// the raw xml.StartElement (no allocation), and any non-selected record is
// discarded via decoder.Skip() - a cheap subtree skip - without ever being
// unmarshaled. Only selected-type records pay for DecodeElement, and only
// those that also land inside a workout window are retained.
func decodeAppleSamplings(r io.Reader, windows []workoutWindow) error {
	decoder := xml.NewDecoder(r)
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}

		start, ok := token.(xml.StartElement)
		if !ok || start.Name.Local != "Record" {
			continue
		}

		samplingType, selected := selectedRecordSamplingType(start)
		if !selected {
			if err := decoder.Skip(); err != nil {
				return err
			}
			continue
		}

		var rec appleRecord
		if err := decoder.DecodeElement(&rec, &start); err != nil {
			return err
		}

		ts, err := parseAppleTime(rec.StartDate)
		if err != nil {
			continue
		}
		value, err := strconv.ParseFloat(rec.Value, 64)
		if err != nil {
			continue
		}

		activity := findOwningActivity(windows, ts)
		if activity == nil {
			continue
		}
		activity.Samplings = append(activity.Samplings, ActivitySampling{
			SamplingType: samplingType,
			Source:       rec.SourceName,
			Ts:           ts,
			Value:        value,
			Unit:         rec.Unit,
		})
	}
	return nil
}

// selectedRecordSamplingType reads the "type" attr straight off a raw
// <Record> StartElement, without decoding the element. This keeps the
// common (unselected) case to an attribute scan followed by decoder.Skip().
func selectedRecordSamplingType(start xml.StartElement) (string, bool) {
	for _, attr := range start.Attr {
		if attr.Name.Local == "type" {
			samplingType, ok := selectedRecordTypes[attr.Value]
			return samplingType, ok
		}
	}
	return "", false
}

// applyLapDistanceMetrics gives every lap the distance its own window covers
// and the pace that distance implies, once pass 2 has attached the activity's
// distance samplings. A lap with no distance samples keeps both fields unset
// rather than reporting a computed zero.
func applyLapDistanceMetrics(activities []ActivityObservation) {
	for i := range activities {
		applyActivityLapDistance(&activities[i])
	}
}

// lapDistanceSource names the one source whose distance samples describe the
// activity's laps, or "" when there is no distance sample to attribute. The
// owner's Watch and iPhone both log the same minutes of a run, so summing every
// source's samples counted one run's kilometers twice. The workout's own source
// wins whenever it logged distance samples, since that is the device the lap
// events came from. Otherwise - the workout's source logged none, or the
// activity carries no source name - the source with the most distance samples
// in the workout window wins, and a tie goes to the lexically first name so
// the choice is the same on every import of the same export.
//
// Records written without a sourceName are a bucket of their own, named "",
// not a wildcard over every source; the empty name sorts first, so it wins a
// tie like any other name. The chosen bool keeps that empty winner distinct
// from "nothing chosen yet" - without it a later source would overwrite it.
func lapDistanceSource(activity *ActivityObservation) string {
	counts := make(map[string]int)
	for _, sampling := range activity.Samplings {
		if sampling.SamplingType == samplingTypeDistance {
			counts[sampling.Source]++
		}
	}
	if len(counts) == 0 {
		return ""
	}
	if activity.SourceName != "" && counts[activity.SourceName] > 0 {
		return activity.SourceName
	}

	best := ""
	chosen := false
	for source, count := range counts {
		if !chosen || count > counts[best] || (count == counts[best] && source < best) {
			best, chosen = source, true
		}
	}
	return best
}

// applyActivityLapDistance sums the distance samples of the lap's own source
// whose start falls in each lap's [start, end) window, so a sample exactly on
// a lap boundary belongs to the lap that starts there and never to both.
// Metric conversion uses the sample's own unit.
func applyActivityLapDistance(activity *ActivityObservation) {
	if len(activity.Laps) == 0 || len(activity.Samplings) == 0 {
		return
	}

	source := lapDistanceSource(activity)

	for i := range activity.Laps {
		lap := &activity.Laps[i]
		if lap.StartTs == nil || lap.EndTs == nil {
			continue
		}

		distanceM := 0.0
		sampled := false
		for _, sampling := range activity.Samplings {
			if sampling.SamplingType != samplingTypeDistance {
				continue
			}
			// The source is compared as-is, empty name included: when the
			// unnamed bucket won lapDistanceSource, only it counts.
			if sampling.Source != source {
				continue
			}
			if sampling.Ts.Before(*lap.StartTs) || !sampling.Ts.Before(*lap.EndTs) {
				continue
			}
			distanceM += distanceToMeters(sampling.Value, sampling.Unit)
			sampled = true
		}
		if !sampled || distanceM <= 0 {
			continue
		}

		lap.DistanceM = &distanceM
		if lap.DurationS != nil {
			pace := float64(*lap.DurationS) / (distanceM / 1000.0)
			lap.AvgPaceSPerKM = &pace
		}
	}
}
