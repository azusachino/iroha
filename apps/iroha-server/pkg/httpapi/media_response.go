package httpapi

import (
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
	"github.com/google/uuid"
)

type mediaListResponse struct {
	Items        []mediaResponse `json:"items"`
	NextCursor   *string         `json:"next_cursor"`
	HasMore      bool            `json:"has_more"`
	StatusCounts map[string]int  `json:"status_counts"`
	ActiveCount  int             `json:"active_count"`
}

type mediaResponse struct {
	ID                 string    `json:"id"`
	Title              string    `json:"title"`
	MediaType          string    `json:"media_type"`
	ItemRole           string    `json:"item_role"`
	CoverImageURL      string    `json:"cover_image_url,omitempty"`
	Status             *string   `json:"status,omitempty"`
	Position           *float64  `json:"position,omitempty"`
	Total              *float64  `json:"total,omitempty"`
	Unit               *string   `json:"unit,omitempty"`
	ProgressPercent    *float64  `json:"progress_percent,omitempty"`
	LastUpdateAt       time.Time `json:"last_update_at"`
	Rating             *float64  `json:"rating,omitempty"`
	HiddenFromContinue bool      `json:"hidden_from_continue"`
	OriginalTitle      string    `json:"original_title,omitempty"`
	EpisodeCount       *int      `json:"episode_count,omitempty"`
	ChapterCount       *int      `json:"chapter_count,omitempty"`
	Publisher          string    `json:"publisher,omitempty"`
	ReadingTimeSeconds *int      `json:"reading_time_seconds,omitempty"`
	StartedOn          *string   `json:"started_on,omitempty"`
	CompletedOn        *string   `json:"completed_on,omitempty"`
}

type mediaDetailResponse struct {
	Item         mediaResponse              `json:"item"`
	Work         mediaWorkResponse          `json:"work"`
	Progress     *mediaProgressResponse     `json:"progress,omitempty"`
	ExternalRefs []mediaExternalRefResponse `json:"external_refs"`
	Creators     []mediaCreatorResponse     `json:"creators"`
	Relations    []mediaRelationResponse    `json:"relations"`
	Events       []mediaEventResponse       `json:"events"`
	Updates      []mediaChangeResponse      `json:"updates"`
}

type mediaWorkResponse struct {
	ID               string     `json:"id"`
	WorkKind         string     `json:"work_kind"`
	PrimaryTitle     string     `json:"primary_title"`
	OriginalTitle    string     `json:"original_title"`
	OriginalLanguage string     `json:"original_language"`
	FirstReleaseDate *time.Time `json:"first_release_date,omitempty"`
	Description      string     `json:"description"`
}

type mediaProgressResponse struct {
	Status             string     `json:"status"`
	SourceKind         string     `json:"source_kind,omitempty"`
	Unit               string     `json:"unit"`
	Position           *float64   `json:"position,omitempty"`
	Total              *float64   `json:"total,omitempty"`
	ProgressPercent    *float64   `json:"progress_percent,omitempty"`
	StartedOn          *string    `json:"started_on,omitempty"`
	LastUpdateAt       *time.Time `json:"last_update_at,omitempty"`
	CompletedOn        *string    `json:"completed_on,omitempty"`
	PlayCount          int        `json:"play_count"`
	ReadingTimeSeconds *int       `json:"reading_time_seconds,omitempty"`
}

type mediaExternalRefResponse struct {
	Provider    string   `json:"provider"`
	ExternalID  string   `json:"external_id"`
	ExternalURL string   `json:"external_url,omitempty"`
	MatchedBy   string   `json:"matched_by"`
	Confidence  *float64 `json:"confidence,omitempty"`
}

type mediaCreatorResponse struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

type mediaRelationResponse struct {
	ID            string `json:"id"`
	RelationType  string `json:"relation_type"`
	Direction     string `json:"direction"`
	RelatedItemID string `json:"related_item_id"`
	RelatedTitle  string `json:"related_title"`
	RelatedType   string `json:"related_type"`
	CoverImageURL string `json:"cover_image_url,omitempty"`
}

type mediaEventResponse struct {
	ID              string    `json:"id"`
	EventType       string    `json:"event_type"`
	EventAt         time.Time `json:"event_at"`
	Unit            string    `json:"unit,omitempty"`
	Position        *float64  `json:"position,omitempty"`
	Total           *float64  `json:"total,omitempty"`
	ProgressPercent *float64  `json:"progress_percent,omitempty"`
	Rating          *float64  `json:"rating,omitempty"`
	Note            string    `json:"note,omitempty"`
}

type mediaCreateEventRequest struct {
	MediaID         string    `json:"media_id"`
	EventType       string    `json:"event_type"`
	EventAt         time.Time `json:"event_at"`
	SourceKind      string    `json:"source_kind"`
	IdempotencyKey  string    `json:"idempotency_key"`
	Unit            string    `json:"unit"`
	Position        *float64  `json:"position"`
	Total           *float64  `json:"total"`
	ProgressPercent *float64  `json:"progress_percent"`
	Rating          *float64  `json:"rating"`
	RatingScale     *float64  `json:"rating_scale"`
	Note            string    `json:"note"`
}

type mediaChangeListResponse struct {
	Items      []mediaChangeResponse `json:"items"`
	NextCursor *string               `json:"next_cursor"`
	HasMore    bool                  `json:"has_more"`
}

type mediaChangeResponse struct {
	ID                 string     `json:"id"`
	MediaID            string     `json:"media_id"`
	Title              string     `json:"title"`
	OriginalTitle      string     `json:"original_title,omitempty"`
	CoverImageURL      string     `json:"cover_image_url,omitempty"`
	SourceKind         string     `json:"source_kind"`
	ChangeKind         string     `json:"change_kind"`
	TimeBasis          string     `json:"time_basis"`
	ObservedAt         time.Time  `json:"observed_at"`
	EffectiveAt        *time.Time `json:"effective_at,omitempty"`
	EffectiveOn        *string    `json:"effective_on,omitempty"`
	DatePrecision      string     `json:"date_precision,omitempty"`
	ProviderRecordedAt *time.Time `json:"provider_recorded_at,omitempty"`
	SourceEventID      string     `json:"source_event_id,omitempty"`
	RawFileID          string     `json:"raw_file_id,omitempty"`
	Status             string     `json:"status,omitempty"`
	Unit               string     `json:"unit,omitempty"`
	Position           *float64   `json:"position,omitempty"`
	Total              *float64   `json:"total,omitempty"`
	ProgressPercent    *float64   `json:"progress_percent,omitempty"`
	Rating             *float64   `json:"rating,omitempty"`
	Note               string     `json:"note,omitempty"`
	RepeatCount        int        `json:"repeat_count"`
}

type mediaEventListResponse struct {
	Items      []mediaHomeEventResponse `json:"items"`
	NextCursor *string                  `json:"next_cursor"`
	HasMore    bool                     `json:"has_more"`
}

type mediaHomeEventResponse struct {
	ID              string    `json:"id"`
	MediaID         string    `json:"media_id"`
	Title           string    `json:"title"`
	OriginalTitle   string    `json:"original_title,omitempty"`
	CoverImageURL   string    `json:"cover_image_url,omitempty"`
	EventType       string    `json:"event_type"`
	OccurredAt      time.Time `json:"occurred_at"`
	Unit            string    `json:"unit,omitempty"`
	Position        *float64  `json:"position,omitempty"`
	Total           *float64  `json:"total,omitempty"`
	ProgressPercent *float64  `json:"progress_percent,omitempty"`
	Rating          *float64  `json:"rating,omitempty"`
	Note            string    `json:"note,omitempty"`
}

func mediaEventID(id uuid.UUID) string {
	return ids.Encode(ids.MediaEventPrefix, id)
}

func toMediaResponse(row media.Item) mediaResponse {
	return mediaResponse{
		ID:                 ids.Encode(ids.MediaPrefix, row.ID),
		Title:              row.Title,
		MediaType:          row.MediaType,
		ItemRole:           row.ItemRole,
		CoverImageURL:      mediaCoverURL(row.ID, row.CoverImageURL),
		Status:             row.Status,
		Position:           row.Position,
		Total:              row.Total,
		Unit:               row.Unit,
		ProgressPercent:    row.ProgressPercent,
		LastUpdateAt:       row.LastUpdateAt,
		Rating:             normalizedRating(row.Rating, row.RatingScale),
		HiddenFromContinue: row.HiddenFromContinue,
		OriginalTitle:      row.OriginalTitle,
		Publisher:          row.Publisher,
		ReadingTimeSeconds: row.ReadingTimeSeconds,
		EpisodeCount:       row.EpisodeCount,
		ChapterCount:       row.ChapterCount,
		StartedOn:          partialDateString(row.StartedOnValue, row.StartedOnPrecision),
		CompletedOn:        partialDateString(row.CompletedOnValue, row.CompletedOnPrecision),
	}
}

func toMediaChangeResponse(change media.Change) mediaChangeResponse {
	rawFileID := ""
	if change.RawFileID != nil {
		rawFileID = ids.Encode(ids.RawFilePrefix, *change.RawFileID)
	}
	return mediaChangeResponse{
		ID: ids.Encode(ids.MediaChangePrefix, change.ID), MediaID: ids.Encode(ids.MediaPrefix, change.MediaItemID),
		Title: change.Title, OriginalTitle: change.OriginalTitle, CoverImageURL: mediaCoverURL(change.MediaItemID, change.CoverImageURL),
		SourceKind: change.SourceKind, ChangeKind: change.ChangeKind, TimeBasis: change.TimeBasis,
		ObservedAt: change.ObservedAt, EffectiveAt: change.EffectiveAt,
		EffectiveOn:   partialDateString(change.EffectiveOnValue, change.EffectiveOnPrecision),
		DatePrecision: change.EffectiveOnPrecision, ProviderRecordedAt: change.ProviderRecordedAt,
		SourceEventID: change.SourceEventID, RawFileID: rawFileID,
		Status: change.Status, Unit: change.Unit, Position: change.Position, Total: change.Total,
		ProgressPercent: change.ProgressPercent, Rating: normalizedRating(change.Rating, change.RatingScale),
		Note: change.Note, RepeatCount: change.RepeatCount,
	}
}

func partialDateString(value *time.Time, precision string) *string {
	if value == nil {
		return nil
	}
	var format string
	switch precision {
	case "year":
		format = "2006"
	case "month":
		format = "2006-01"
	case "day":
		format = "2006-01-02"
	default:
		return nil
	}
	result := value.UTC().Format(format)
	return &result
}

func normalizedRating(rating, scale *float64) *float64 {
	if rating == nil || scale == nil || *scale <= 0 {
		return nil
	}
	normalized := *rating / *scale * 10
	return &normalized
}
