// Stable workout identity and content-hash inputs.
package parsers

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"regexp"
	"sort"
	"strings"
)

func stableWorkoutSourceKey(workout appleWorkout) string {
	return strings.Join([]string{
		workout.SourceName,
		stableDeviceKey(workout.Device),
		workout.WorkoutActivityType,
		workout.StartDate,
		workout.EndDate,
		workout.Duration,
	}, "|")
}

// deviceFieldRe extracts "name:" and "hardware:" values out of Apple's
// HKDevice description string, e.g.:
//
//	<<HKDevice: 0x8dcef18c0>, name:Apple Watch, manufacturer:Apple Inc.,
//	  model:Watch, hardware:Watch7,1, software:10.2, creation date:...>>
//
// The leading "0x..." token is a runtime pointer and "creation date:" is
// wall-clock capture time - both are volatile and differ between exports of
// the SAME physical device. Only "name" and "hardware" are stable, so those
// are the only fields pulled out.
var deviceFieldRe = regexp.MustCompile(`(?:^|,\s*)(name|hardware):([^,>]*)`)

// stableDeviceKey normalizes a raw Apple HKDevice description string into a
// fingerprint that is stable across exports of the same device, by
// extracting only the "name" and "hardware" fields and dropping the
// volatile pointer address and creation-date segment.
func stableDeviceKey(device string) string {
	if device == "" {
		return ""
	}
	matches := deviceFieldRe.FindAllStringSubmatch(device, -1)
	if len(matches) == 0 {
		return ""
	}
	values := make(map[string]string, len(matches))
	for _, m := range matches {
		values[m[1]] = strings.TrimSpace(m[2])
	}
	return fmt.Sprintf("name=%s;hardware=%s", values["name"], values["hardware"])
}

// workoutContentHash computes a sha256 hex digest over the change-relevant
// fields of a workout: its own attrs (with device normalized via
// stableDeviceKey, since the raw device string carries a volatile pointer
// and creation date that would otherwise make every re-export look
// "changed"), its WorkoutStatistics entries in document order, its
// WorkoutEvent entries in document order (laps are derived from these -
// see deriveWorkoutLaps), and its workout-level MetadataEntry values
// deduped by key (real exports can repeat metadata keys under one Workout)
// and sorted for determinism.
func workoutContentHash(workout appleWorkout) string {
	var b strings.Builder

	fmt.Fprintf(&b, "type=%s\n", workout.WorkoutActivityType)
	fmt.Fprintf(&b, "start=%s\n", workout.StartDate)
	fmt.Fprintf(&b, "end=%s\n", workout.EndDate)
	fmt.Fprintf(&b, "duration=%s\n", workout.Duration)
	fmt.Fprintf(&b, "durationUnit=%s\n", workout.DurationUnit)
	fmt.Fprintf(&b, "totalDistance=%s\n", workout.TotalDistance)
	fmt.Fprintf(&b, "totalDistanceUnit=%s\n", workout.TotalDistanceUnit)
	fmt.Fprintf(&b, "sourceName=%s\n", workout.SourceName)
	fmt.Fprintf(&b, "sourceVersion=%s\n", workout.SourceVersion)
	fmt.Fprintf(&b, "device=%s\n", stableDeviceKey(workout.Device))

	if workout.WorkoutRoute != nil && workout.WorkoutRoute.FileReference != nil {
		fmt.Fprintf(&b, "routePath=%s\n", workout.WorkoutRoute.FileReference.Path)
	}
	fmt.Fprintf(&b, "routeSyncId=%s\n", workout.WorkoutRoute.syncIdentifier())

	for _, stat := range workout.Statistics {
		fmt.Fprintf(&b, "stat:type=%s|sum=%s|avg=%s|max=%s|min=%s|unit=%s|start=%s|end=%s\n",
			stat.Type, stat.Sum, stat.Average, stat.Maximum, stat.Minimum, stat.Unit, stat.StartDate, stat.EndDate)
	}

	// Events are not otherwise reflected in the hashed workout attrs, but
	// laps are now derived from them (see deriveWorkoutLaps), so a change
	// in events must be treated as a content change even though the
	// workout-level attrs and statistics are unchanged.
	for _, event := range workout.Events {
		fmt.Fprintf(&b, "event:type=%s|date=%s|duration=%s|durationUnit=%s\n",
			event.Type, event.Date, event.Duration, event.DurationUnit)
	}

	metadata := make(map[string]string, len(workout.MetadataEntries))
	for _, entry := range workout.MetadataEntries {
		metadata[entry.Key] = entry.Value
	}
	keys := make([]string, 0, len(metadata))
	for key := range metadata {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		fmt.Fprintf(&b, "meta:%s=%s\n", key, metadata[key])
	}

	sum := sha256.Sum256([]byte(b.String()))
	return hex.EncodeToString(sum[:])
}
