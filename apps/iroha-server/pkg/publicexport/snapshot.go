package publicexport

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/activities"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/geocode"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
)

// Snapshot is the sanitized public projection served live by /public/v1: the
// same summary, activity list, routes, and meta a static export writes.
type Snapshot struct {
	Summary    activities.Summary
	Activities []Activity
	Routes     RouteFeatureCollection
	Meta       Meta
}

// Scope is the calendar window one public representation covers: a single
// year, every year, or the records with no usable date. The zero value means
// every year, so the static export and any caller that predates scoping keep
// the whole projection.
type Scope struct {
	All     bool
	Undated bool
	Year    int
}

// Key is the stable cache name of a scope.
func (s Scope) Key() string {
	switch {
	case s.Undated:
		return "undated"
	case s.All || s.Year == 0:
		return "all"
	default:
		return strconv.Itoa(s.Year)
	}
}

// YearString is the activity summary's year argument; empty means lifetime.
func (s Scope) YearString() string {
	if s.Undated || s.Year == 0 {
		return ""
	}
	return strconv.Itoa(s.Year)
}

// Bounds returns the half-open instants of the scope's calendar year in loc.
// The zero scope (every year) has no bounds, which callers read as "no
// filter" rather than "the epoch".
func (s Scope) Bounds(loc *time.Location) (time.Time, time.Time, bool) {
	if s.All || s.Undated || s.Year == 0 {
		return time.Time{}, time.Time{}, false
	}
	if loc == nil {
		loc = time.UTC
	}
	from := time.Date(s.Year, time.January, 1, 0, 0, 0, 0, loc)
	return from, from.AddDate(1, 0, 0), true
}

// MediaScope converts the public scope to the media query's export scope,
// filing provider instants in the server's calendar zone (zone).
func (s Scope) MediaScope(zone string) media.ExportScope {
	switch {
	case s.Undated:
		return media.NewUndatedScope(zone)
	case s.All || s.Year == 0:
		return media.AllYears(zone)
	default:
		return media.NewYearScope(s.Year, zone)
	}
}

// BuildSnapshot computes and validates the public projection for one scope. It
// never returns data that failed the privacy/schema invariants in Validate.
// loc is the server's calendar timezone: it decides which year an activity
// instant belongs to, so a scope boundary agrees with the dates shown.
func BuildSnapshot(ctx context.Context, activitySvc *activities.Service, geocodeSvc *geocode.Service, now time.Time, scope Scope, loc *time.Location) (Snapshot, error) {
	if loc == nil {
		loc = time.UTC
	}
	summary, err := SummaryInTimezone(activitySvc, scope.YearString(), "", loc.String())
	if err != nil {
		return Snapshot{}, fmt.Errorf("build summary: %w", err)
	}
	from, to, bounded := scope.Bounds(loc)
	list, err := collectAllActivities(activitySvc, from, to, bounded)
	if err != nil {
		return Snapshot{}, fmt.Errorf("collect activities: %w", err)
	}
	routes, err := Routes(ctx, activitySvc, geocodeSvc, false, scope)
	if err != nil {
		return Snapshot{}, fmt.Errorf("build routes: %w", err)
	}
	if err := Validate(summary, list, routes, nil); err != nil {
		return Snapshot{}, fmt.Errorf("validate public projection: %w", err)
	}
	return Snapshot{
		Summary:    summary,
		Activities: list,
		Routes:     routes,
		Meta:       Meta{GeneratedAt: now.UTC(), RoutesIncluded: true, ActivityCount: len(list)},
	}, nil
}

// Detail returns the validated public detail of one activity.
func Detail(activitySvc *activities.Service, id string) (ActivityDetail, bool, error) {
	_, found, err := activitySvc.Get(id)
	if err != nil || !found {
		return ActivityDetail{}, false, err
	}
	details, err := ActivityDetails(activitySvc, []Activity{{ID: id}}, true)
	if err != nil {
		return ActivityDetail{}, false, err
	}
	if err := ValidateActivityDetails(details); err != nil {
		return ActivityDetail{}, false, fmt.Errorf("validate public detail: %w", err)
	}
	return details[id], true, nil
}
