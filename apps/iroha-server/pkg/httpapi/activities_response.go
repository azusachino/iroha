package httpapi

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/activities"
)

type activityListResponse struct {
	Items      []activityResponse `json:"items"`
	NextCursor *string            `json:"next_cursor"`
	HasMore    bool               `json:"has_more"`
}

type activityOverviewResponse struct {
	Summary       activities.Summary      `json:"summary"`
	ActiveDays    []activities.ActiveDay  `json:"active_days"`
	SportsByMonth []activities.SportMonth `json:"sports_by_month"`
	Recent        []activityResponse      `json:"recent"`
	CurrentStreak int                     `json:"current_streak"`
}

type activityResponse struct {
	ID               string     `json:"id"`
	SportType        string     `json:"sport_type"`
	Title            string     `json:"title"`
	StartedAt        time.Time  `json:"started_at"`
	EndedAt          *time.Time `json:"ended_at,omitempty"`
	Timezone         string     `json:"timezone"`
	DistanceM        *float64   `json:"distance_m,omitempty"`
	DurationS        *int       `json:"duration_s,omitempty"`
	MovingTimeS      *int       `json:"moving_time_s,omitempty"`
	ElevationGainM   *float64   `json:"elevation_gain_m,omitempty"`
	AvgHR            *int       `json:"avg_hr,omitempty"`
	MaxHR            *int       `json:"max_hr,omitempty"`
	AvgPaceSPerKM    *float64   `json:"avg_pace_s_per_km,omitempty"`
	SourceKind       string     `json:"source_kind"`
	SourceActivityID string     `json:"source_activity_id,omitempty"`
	FirstRawFileID   string     `json:"first_raw_file_id"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type routePointResponse struct {
	Seq        int        `json:"seq"`
	Ts         *time.Time `json:"ts,omitempty"`
	Lat        float64    `json:"lat"`
	Lon        float64    `json:"lon"`
	ElevationM *float64   `json:"elevation_m,omitempty"`
	DistanceM  *float64   `json:"distance_m,omitempty"`
	SpeedMPS   *float64   `json:"speed_mps,omitempty"`
	HeartRate  *int       `json:"heart_rate,omitempty"`
}

type activitySamplingResponse struct {
	ID           string    `json:"id"`
	SamplingType string    `json:"sampling_type"`
	Ts           time.Time `json:"ts"`
	Value        float64   `json:"value"`
	Unit         string    `json:"unit"`
}

type activityLapResponse struct {
	ID            string     `json:"id"`
	LapNo         int        `json:"lap_no"`
	StartTs       *time.Time `json:"start_ts,omitempty"`
	EndTs         *time.Time `json:"end_ts,omitempty"`
	DistanceM     *float64   `json:"distance_m,omitempty"`
	DurationS     *int       `json:"duration_s,omitempty"`
	AvgHR         *int       `json:"avg_hr,omitempty"`
	AvgPaceSPerKM *float64   `json:"avg_pace_s_per_km,omitempty"`
}

func toActivityResponse(activity models.Activity) activityResponse {
	return activityResponse{
		ID:               ids.Encode(ids.ActivityPrefix, activity.ID),
		SportType:        activity.SportType,
		Title:            activity.Title,
		StartedAt:        activity.StartedAt,
		EndedAt:          activity.EndedAt,
		Timezone:         activity.Timezone,
		DistanceM:        activity.DistanceM,
		DurationS:        activity.DurationS,
		MovingTimeS:      activity.MovingTimeS,
		ElevationGainM:   activity.ElevationGainM,
		AvgHR:            activity.AvgHR,
		MaxHR:            activity.MaxHR,
		AvgPaceSPerKM:    activity.AvgPaceSPerKM,
		SourceKind:       activity.SourceKind,
		SourceActivityID: activity.SourceActivityID,
		FirstRawFileID:   ids.Encode(ids.RawFilePrefix, activity.FirstRawFileID),
		CreatedAt:        activity.CreatedAt,
		UpdatedAt:        activity.UpdatedAt,
	}
}
