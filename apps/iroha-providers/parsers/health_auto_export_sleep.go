// Sleep metrics from a Health Auto Export payload.
package parsers

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
)

func parseHaeSleep(metric haeMetric) ([]observations.Sleep, time.Time, time.Time, error) {
	var (
		sessions []observations.Sleep
		segments []observations.SleepSegment
		minTime  time.Time
		maxTime  time.Time
	)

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

	for _, pt := range metric.Data {
		// Stage segment (startDate, endDate, value)
		if startStr, ok := pt["startDate"].(string); ok {
			endStr, _ := pt["endDate"].(string)
			valStr, _ := pt["value"].(string)
			start, err := parseHaeTime(startStr)
			if err != nil {
				return nil, minTime, maxTime, fmt.Errorf("sleep_analysis startDate: %w", err)
			}
			end, err := parseHaeTime(endStr)
			if err != nil {
				return nil, minTime, maxTime, fmt.Errorf("sleep_analysis endDate: %w", err)
			}
			trackTime(start)
			trackTime(end)
			stage := normalizeHaeSleepStage(valStr)
			segments = append(segments, observations.SleepSegment{
				Stage:     stage,
				StartedAt: start,
				EndedAt:   end,
				Source:    KindHealthAutoExport,
			})
			continue
		}

		// Night aggregate (Summarize Data ON). The optional in-bed timestamps
		// describe an interval supplied by the export.
		startStr, _ := pt["sleepStart"].(string)
		endStr, _ := pt["sleepEnd"].(string)
		startedAt, err := parseHaeTime(startStr)
		if err != nil {
			return nil, minTime, maxTime, fmt.Errorf("sleep_analysis sleepStart: %w", err)
		}
		endedAt, err := parseHaeTime(endStr)
		if err != nil {
			return nil, minTime, maxTime, fmt.Errorf("sleep_analysis sleepEnd: %w", err)
		}

		// Extend the session window to include supplied in-bed timestamps.
		inBedStartStr, _ := pt["inBedStart"].(string)
		inBedEndStr, _ := pt["inBedEnd"].(string)
		inBedStart, hasInBedStart := parseOptionalHaeTime(inBedStartStr)
		inBedEnd, hasInBedEnd := parseOptionalHaeTime(inBedEndStr)
		sessionStart, sessionEnd := startedAt, endedAt
		if hasInBedStart && inBedStart.Before(sessionStart) {
			sessionStart = inBedStart
		}
		if hasInBedEnd && inBedEnd.After(sessionEnd) {
			sessionEnd = inBedEnd
		}

		trackTime(sessionStart)
		trackTime(sessionEnd)

		// WakeDate derived from morning ending
		wakeDate := time.Date(endedAt.Year(), endedAt.Month(), endedAt.Day(), 0, 0, 0, 0, time.UTC)

		inBedH, _ := getFloat(pt, "inBed")
		coreH, _ := getFloat(pt, "core")
		deepH, _ := getFloat(pt, "deep")
		remH, _ := getFloat(pt, "rem")
		awakeH, _ := getFloat(pt, "awake")
		// HAE's unstaged `asleep` is additional to, not part of, `totalSleep`
		// (= core+deep+rem): the 2026-12-13 night arrived as asleep=1.4 next to
		// totalSleep=6.69 and read as a 1.4h nap. Prefer the staged total when
		// HAE sent it, then the plain asleep summary, then the staged sum.
		totalSleepH, _ := getFloat(pt, "totalSleep")
		asleepH, _ := getFloat(pt, "asleep")
		// Keep the raw unstaged `asleep` for the merge gap check below; the
		// switch replaces asleepH with the night total when HAE sent one.
		unstagedAsleepH := asleepH
		switch {
		case totalSleepH > 0:
			asleepH = totalSleepH
		case asleepH == 0:
			asleepH = coreH + deepH + remH
		}

		timeInBedS := int(math.Round(inBedH * 3600))
		// Prefer the supplied interval when both endpoints are valid.
		if hasInBedStart && hasInBedEnd && inBedEnd.After(inBedStart) {
			timeInBedS = int(inBedEnd.Sub(inBedStart).Seconds())
		}
		if timeInBedS == 0 {
			timeInBedS = int(sessionEnd.Sub(sessionStart).Seconds())
		}
		asleepS := int(math.Round(asleepH * 3600))
		if asleepS == 0 {
			asleepS = timeInBedS
		}

		// HAE's daily roll-up can merge a night and a later nap into one
		// non-contiguous window: the span then exceeds staged + awake + the
		// unstaged nap by hours. Bound the canonical row to the night, so a
		// later same-key push cannot stretch the morning observation into a
		// 15h window with bogus efficiency (#292).
		coreS := int(math.Round(coreH * 3600))
		deepS := int(math.Round(deepH * 3600))
		remS := int(math.Round(remH * 3600))
		awakeS := int(math.Round(awakeH * 3600))
		stagedS := coreS + deepS + remS
		spanS := int(sessionEnd.Sub(sessionStart).Seconds())
		accountedS := stagedS + awakeS + int(math.Round(unstagedAsleepH*3600))
		if stagedS > 0 && spanS-accountedS > haeMergedSleepGapS {
			if timeInBedS <= 0 || timeInBedS > stagedS+awakeS+haeMergedSleepGapS {
				timeInBedS = stagedS + awakeS
			}
			// The unstaged nap `asleep` must never become the night's sleep:
			// keep totalSleep when it fits the bounded window, else the staged sum.
			if totalSleepH <= 0 || asleepS > timeInBedS {
				asleepS = stagedS
			}
			if timeInBedS < asleepS {
				timeInBedS = asleepS
			}
			sessionEnd = sessionStart.Add(time.Duration(timeInBedS) * time.Second)
		}

		efficiency := 0.0
		if timeInBedS > 0 {
			efficiency = float64(asleepS) / float64(timeInBedS)
		}
		if efficiency > 1.0 {
			efficiency = 1.0
		}

		sessions = append(sessions, observations.Sleep{
			WakeDate:     wakeDate,
			StartedAt:    sessionStart,
			EndedAt:      sessionEnd,
			TimeInBedS:   timeInBedS,
			AsleepS:      asleepS,
			Efficiency:   efficiency,
			IsMainSleep:  asleepS >= 3*3600,
			CoreS:        coreS,
			DeepS:        deepS,
			RemS:         remS,
			AwakeS:       awakeS,
			UnspecifiedS: 0,
			Source:       KindHealthAutoExport,
		})
	}

	// Summarize Data OFF sends only stage intervals, which cannot form a night.
	if len(sessions) == 0 && len(segments) > 0 {
		return nil, minTime, maxTime, errors.New("sleep_analysis has stage intervals but no nightly summary; enable Summarize Data in Health Auto Export")
	}

	// Attach segments to corresponding night session if inside [StartedAt, EndedAt]
	for i := range sessions {
		for _, seg := range segments {
			if !seg.StartedAt.Before(sessions[i].StartedAt.Add(-time.Hour)) && !seg.EndedAt.After(sessions[i].EndedAt.Add(time.Hour)) {
				sessions[i].Segments = append(sessions[i].Segments, seg)
			}
		}
	}

	return sessions, minTime, maxTime, nil
}

func normalizeHaeSleepStage(val string) string {
	switch strings.ToLower(val) {
	case "core":
		return SleepStageCore
	case "deep":
		return SleepStageDeep
	case "rem":
		return SleepStageREM
	case "awake":
		return SleepStageAwake
	case "inbed", "in_bed":
		return SleepStageInBed
	default:
		return SleepStageAsleepUnspecified
	}
}
