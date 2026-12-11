// Workouts from a Health Auto Export payload.
package parsers

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/i18n"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
)

func parseHaeWorkout(w haeWorkout, rawHash string) (observations.Activity, error) {
	if w.ID == "" {
		return observations.Activity{}, errors.New("workout missing id")
	}
	startedAt, err := parseHaeTime(w.Start)
	if err != nil {
		return observations.Activity{}, fmt.Errorf("workout %s invalid start: %w", w.ID, err)
	}

	var endedAt *time.Time
	if w.End != "" {
		if e, err := parseHaeTime(w.End); err == nil {
			endedAt = &e
		}
	}

	durationS := int(math.Round(w.Duration))
	var distanceM *float64
	if w.Distance != nil {
		d := w.Distance.Qty
		switch strings.ToLower(w.Distance.Units) {
		case "km":
			d *= 1000
		case "mi", "miles":
			d *= 1609.34
		}
		distanceM = &d
	}

	// Health Auto Export formats w.Name with Apple's localized string API, so
	// the taxonomy owns the canonical title and sport slug for every locale.
	// HAE carries no indoor/outdoor metadata; a route is the only location
	// evidence available, which keeps a bare "ラン" honestly at "Run".
	sportType, title, titleOrigin := resolveProviderActivity(w.Name, i18n.ActivityContext{
		Provider:   appleHealthProvider,
		SourceKind: KindHealthAutoExport,
		HasRoute:   len(w.Route) > 0,
		DistanceM:  distanceM,
	})

	var caloriesKcal *float64
	if w.ActiveEnergyBurned != nil {
		c := w.ActiveEnergyBurned.Qty
		if strings.EqualFold(w.ActiveEnergyBurned.Units, "kJ") {
			c /= kilojoulesPerKilocalorie
		}
		caloriesKcal = &c
	}

	var avgHR *int
	var maxHR *int
	if w.HeartRate != nil {
		if w.HeartRate.Avg != nil {
			avg := int(math.Round(w.HeartRate.Avg.Qty))
			avgHR = &avg
		}
		if w.HeartRate.Max != nil {
			max := int(math.Round(w.HeartRate.Max.Qty))
			maxHR = &max
		}
	}

	// Parse GPS Route
	routePoints := make([]observations.RoutePoint, 0, len(w.Route))
	for _, rp := range w.Route {
		t, err := parseHaeTime(rp.Timestamp)
		if err != nil {
			t = startedAt
		}
		elev := rp.Altitude
		routePoints = append(routePoints, observations.RoutePoint{
			Ts:         &t,
			Lat:        rp.Latitude,
			Lon:        rp.Longitude,
			ElevationM: &elev,
		})
	}

	// Parse Heart Rate Samplings
	samplings := make([]observations.Sampling, 0, len(w.HeartRateData))
	for _, hr := range w.HeartRateData {
		t, err := parseHaeTime(hr.Date)
		if err != nil {
			continue
		}
		val := hr.Avg
		if val == 0 {
			val = hr.Min
		}
		samplings = append(samplings, observations.Sampling{
			SamplingType: "heart_rate",
			Ts:           t,
			Value:        val,
			Unit:         "bpm",
		})
	}

	var avgPace *float64
	if distanceM != nil && *distanceM > 0 && durationS > 0 {
		pace := float64(durationS) / (*distanceM / 1000.0)
		avgPace = &pace
	}

	return observations.Activity{
		Provider:         appleHealthProvider,
		ExternalID:       w.ID,
		SourceActivityID: w.ID,
		SportType:        sportType,
		Title:            title,
		TitleOrigin:      titleOrigin,
		StartedAt:        startedAt,
		EndedAt:          endedAt,
		DistanceM:        distanceM,
		DurationS:        &durationS,
		AvgPaceSPerKM:    avgPace,
		AvgHR:            avgHR,
		MaxHR:            maxHR,
		CaloriesKcal:     caloriesKcal,
		RoutePoints:      routePoints,
		Samplings:        samplings,
		SourceKind:       KindHealthAutoExport,
		ContentHash:      rawHash,
	}, nil
}
