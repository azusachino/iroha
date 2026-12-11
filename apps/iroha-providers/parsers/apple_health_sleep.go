// Sleep-analysis records grouped into sessions.
package parsers

import (
	"encoding/xml"
	"io"
	"sort"
	"strings"
	"time"
)

func decodeAppleSleepSegments(r io.Reader) ([]SleepSegmentObservation, error) {
	decoder := xml.NewDecoder(r)
	segments := make([]SleepSegmentObservation, 0)
	for {
		token, err := decoder.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}

		start, ok := token.(xml.StartElement)
		if !ok || start.Name.Local != "Record" {
			continue
		}
		stage, selected := selectedAppleSleepStage(start)
		if !selected {
			if err := decoder.Skip(); err != nil {
				return nil, err
			}
			continue
		}

		var record appleRecord
		if err := decoder.DecodeElement(&record, &start); err != nil {
			return nil, err
		}
		startedAt, err := parseAppleTime(record.StartDate)
		if err != nil {
			continue
		}
		endedAt, err := parseAppleTime(record.EndDate)
		if err != nil || endedAt.Before(startedAt) {
			continue
		}
		segments = append(segments, SleepSegmentObservation{
			Stage:     stage,
			StartedAt: startedAt,
			EndedAt:   endedAt,
			Source:    record.SourceName,
		})
	}

	sort.SliceStable(segments, func(i, j int) bool {
		return segments[i].StartedAt.Before(segments[j].StartedAt)
	})
	return segments, nil
}

func selectedAppleSleepStage(start xml.StartElement) (string, bool) {
	var recordType, value string
	for _, attr := range start.Attr {
		switch attr.Name.Local {
		case "type":
			recordType = attr.Value
		case "value":
			value = attr.Value
		}
	}
	if recordType != "HKCategoryTypeIdentifierSleepAnalysis" {
		return "", false
	}
	stage, ok := appleSleepStages[value]
	return stage, ok
}

func sessionizeSleepSegments(segments []SleepSegmentObservation, gap time.Duration) []SleepObservation {
	if len(segments) == 0 {
		return nil
	}
	sorted := append([]SleepSegmentObservation(nil), segments...)
	sort.SliceStable(sorted, func(i, j int) bool {
		return sorted[i].StartedAt.Before(sorted[j].StartedAt)
	})

	sessions := make([]SleepObservation, 0)
	current := []SleepSegmentObservation{sorted[0]}
	currentEnd := sorted[0].EndedAt
	for _, segment := range sorted[1:] {
		if segment.StartedAt.Sub(currentEnd) <= gap {
			current = append(current, segment)
			if segment.EndedAt.After(currentEnd) {
				currentEnd = segment.EndedAt
			}
			continue
		}
		sessions = append(sessions, buildSleepSession(current))
		current = []SleepSegmentObservation{segment}
		currentEnd = segment.EndedAt
	}
	sessions = append(sessions, buildSleepSession(current))
	return sessions
}

func buildSleepSession(segments []SleepSegmentObservation) SleepObservation {
	byStage := make(map[string][]sleepInterval)
	sources := make(map[string]struct{})
	for _, segment := range segments {
		byStage[segment.Stage] = append(byStage[segment.Stage], sleepInterval{start: segment.StartedAt, end: segment.EndedAt})
		if segment.Source != "" {
			sources[segment.Source] = struct{}{}
		}
	}

	startedAt := segments[0].StartedAt
	endedAt := segments[0].EndedAt
	for _, segment := range segments[1:] {
		if segment.EndedAt.After(endedAt) {
			endedAt = segment.EndedAt
		}
	}
	timeInBed := unionSleepSeconds(byStage[SleepStageInBed])
	if timeInBed == 0 {
		timeInBed = endedAt.Sub(startedAt).Seconds()
	}
	asleepIntervals := make([]sleepInterval, 0)
	for _, stage := range []string{SleepStageCore, SleepStageDeep, SleepStageREM, SleepStageAsleepUnspecified} {
		asleepIntervals = append(asleepIntervals, byStage[stage]...)
	}
	asleep := unionSleepSeconds(asleepIntervals)

	stageSeconds := func(stage string) int {
		return int(unionSleepSeconds(byStage[stage]))
	}
	timeInBedS := int(timeInBed)
	asleepS := int(asleep)
	efficiency := 0.0
	if timeInBed > 0 {
		efficiency = asleep / timeInBed
	}
	wakeDate := time.Date(endedAt.Year(), endedAt.Month(), endedAt.Day(), 0, 0, 0, 0, endedAt.Location())
	return SleepObservation{
		WakeDate:     wakeDate,
		StartedAt:    startedAt,
		EndedAt:      endedAt,
		TimeInBedS:   timeInBedS,
		AsleepS:      asleepS,
		Efficiency:   efficiency,
		IsMainSleep:  asleep >= MainSleepThreshold.Seconds(),
		CoreS:        stageSeconds(SleepStageCore),
		DeepS:        stageSeconds(SleepStageDeep),
		RemS:         stageSeconds(SleepStageREM),
		AwakeS:       stageSeconds(SleepStageAwake),
		UnspecifiedS: stageSeconds(SleepStageAsleepUnspecified),
		Source:       strings.Join(sortedSleepSources(sources), ","),
		Segments:     append([]SleepSegmentObservation(nil), segments...),
	}
}

type sleepInterval struct {
	start time.Time
	end   time.Time
}

func unionSleepSeconds(intervals []sleepInterval) float64 {
	if len(intervals) == 0 {
		return 0
	}
	sorted := append([]sleepInterval(nil), intervals...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].start.Before(sorted[j].start) })
	start, end := sorted[0].start, sorted[0].end
	total := 0.0
	for _, interval := range sorted[1:] {
		if interval.start.After(end) {
			total += end.Sub(start).Seconds()
			start, end = interval.start, interval.end
			continue
		}
		if interval.end.After(end) {
			end = interval.end
		}
	}
	return total + end.Sub(start).Seconds()
}

func sortedSleepSources(sources map[string]struct{}) []string {
	values := make([]string, 0, len(sources))
	for source := range sources {
		values = append(values, source)
	}
	sort.Strings(values)
	return values
}

var appleSleepStages = map[string]string{
	"HKCategoryValueSleepAnalysisInBed":             SleepStageInBed,
	"HKCategoryValueSleepAnalysisAwake":             SleepStageAwake,
	"HKCategoryValueSleepAnalysisAsleepCore":        SleepStageCore,
	"HKCategoryValueSleepAnalysisAsleepDeep":        SleepStageDeep,
	"HKCategoryValueSleepAnalysisAsleepREM":         SleepStageREM,
	"HKCategoryValueSleepAnalysisAsleepUnspecified": SleepStageAsleepUnspecified,
}
