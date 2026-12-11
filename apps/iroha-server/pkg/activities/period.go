package activities

import (
	"errors"
	"fmt"
	"sort"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
)

// PeriodFilters defines an activity report window. From is inclusive and To
// is exclusive. Callers provide calendar boundaries in Timezone; converting
// them to UTC before querying keeps membership stable across database session
// timezones.
type PeriodFilters struct {
	From     time.Time
	To       time.Time
	Timezone string
}

// PeriodSummary returns corrected totals for one requested-timezone window.
// It is deliberately separate from Summary, whose year/month buckets retain
// the legacy public-export shape.
func (s *Service) PeriodSummary(filters PeriodFilters) (SummaryTotals, error) {
	rows, err := s.periodActivities(filters)
	if err != nil {
		return SummaryTotals{}, err
	}

	var totals SummaryTotals
	for _, activity := range rows {
		totals.ActivityCount++
		if activity.DistanceM == nil {
			totals.DistanceUnknownCount++
		} else {
			totals.DistanceKnownCount++
			totals.DistanceM += *activity.DistanceM
		}
		if activity.DurationS != nil {
			totals.DurationS += *activity.DurationS
		}
		if activity.ElevationGainM != nil {
			totals.ElevationGainM += *activity.ElevationGainM
		}
	}
	return totals, nil
}

// PeriodActivities exposes the selected canonical activity rows to server-side
// metric resolvers. The resolver owns aggregation; this method only applies the
// existing timezone-aware period membership and hydration rules.
func (s *Service) PeriodActivities(filters PeriodFilters) ([]models.Activity, error) {
	return s.periodActivities(filters)
}

func (s *Service) PeriodReport(filters PeriodFilters) (PeriodReport, error) {
	rows, err := s.periodActivities(filters)
	if err != nil {
		return PeriodReport{}, err
	}

	result := PeriodReport{BySport: make([]PeriodSportTotal, 0)}
	bySport := make(map[string]*PeriodSportTotal)
	for _, activity := range rows {
		result.Totals.ActivityCount++
		if activity.DistanceM == nil {
			result.Totals.DistanceUnknownCount++
		} else {
			result.Totals.DistanceKnownCount++
			result.Totals.DistanceM += *activity.DistanceM
		}
		if activity.DurationS != nil {
			result.Totals.DurationS += *activity.DurationS
		}
		sportType := observations.NormalizeSport(activity.SportType)
		total := bySport[sportType]
		if total == nil {
			total = &PeriodSportTotal{Sport: sportType}
			bySport[sportType] = total
			result.BySport = append(result.BySport, *total)
		}
		total.ActivityCount++
		if activity.DistanceM != nil {
			total.DistanceKnownCount++
			total.DistanceM += *activity.DistanceM
		}
		if activity.DurationS != nil {
			total.DurationS += *activity.DurationS
		}
	}
	for i := range result.BySport {
		result.BySport[i] = *bySport[result.BySport[i].Sport]
	}
	sort.Slice(result.BySport, func(i, j int) bool { return result.BySport[i].Sport < result.BySport[j].Sport })
	return result, nil
}

func (s *Service) periodActivities(filters PeriodFilters) ([]models.Activity, error) {
	if !filters.From.Before(filters.To) {
		return nil, errors.New("period from must be before to")
	}
	location := time.UTC
	if filters.Timezone != "" {
		var err error
		location, err = time.LoadLocation(filters.Timezone)
		if err != nil {
			return nil, fmt.Errorf("load timezone: %w", err)
		}
	}
	from := filters.From.In(location).UTC()
	to := filters.To.In(location).UTC()

	var rows []models.Activity
	if err := s.db.Where("started_at >= ? AND started_at < ?", from, to).Find(&rows).Error; err != nil {
		return nil, err
	}
	if err := s.hydrateSwimmingDistances(rows); err != nil {
		return nil, fmt.Errorf("period swimming distances: %w", err)
	}
	if err := s.hydrateElevationGain(rows); err != nil {
		return nil, fmt.Errorf("period elevation gain: %w", err)
	}
	return rows, nil
}

// ActivityYearCount is the number of activities recorded in one calendar year.
type ActivityYearCount struct {
	Year  int `gorm:"column:year"`
	Count int `gorm:"column:count"`
}

// PublicYearCounts counts activities per calendar year in the given timezone,
// so the years offered match the boundaries a year-scoped read uses.
func (s *Service) PublicYearCounts(timezone string) ([]ActivityYearCount, error) {
	location, err := time.LoadLocation(timezone)
	if err != nil {
		return nil, fmt.Errorf("load timezone: %w", err)
	}
	var rows []ActivityYearCount
	if err := s.db.Raw(`select extract(year from started_at at time zone ?)::int as year,
			count(*)::int as count
		from tb_activities
		group by 1
		order by 1 desc`, location.String()).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}
