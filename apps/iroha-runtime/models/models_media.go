// Media works, items, creator roles, events and sync state.
package models

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type MediaWork struct {
	ID               uuid.UUID `gorm:"type:uuid;primaryKey"`
	WorkKind         string
	PrimaryTitle     string
	OriginalTitle    string
	OriginalLanguage string
	FirstReleaseDate *time.Time `gorm:"type:date"`
	Description      string
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

func (MediaWork) TableName() string { return "tb_media_works" }

type MediaItem struct {
	ID                   uuid.UUID  `gorm:"type:uuid;primaryKey"`
	WorkID               *uuid.UUID `gorm:"type:uuid"`
	ParentItemID         *uuid.UUID `gorm:"type:uuid"`
	MediaType            string
	ItemRole             string
	Title                string
	SortTitle            string
	Description          string
	ReleaseDate          *time.Time `gorm:"type:date"`
	ReleaseDatePrecision string
	SeasonNumber         *int
	EpisodeNumber        *int
	ChapterNumber        *float64
	VolumeNumber         *float64
	DurationSeconds      *int
	PageCount            *int
	EpisodeCount         *int
	ChapterCount         *int
	Language             string
	Country              string
	Publisher            string
	CoverImageURL        string
	CreatedAt            time.Time
	UpdatedAt            time.Time
}

func (MediaItem) TableName() string { return "tb_media_items" }

type MediaTitle struct {
	ID         uuid.UUID `gorm:"type:uuid;primaryKey"`
	ScopeType  string
	ScopeID    uuid.UUID `gorm:"type:uuid"`
	Title      string
	Language   string
	Script     string
	Region     string
	TitleKind  string
	Provider   string
	IsPrimary  bool
	Confidence *float64
	CreatedAt  time.Time
}

func (MediaTitle) TableName() string { return "tb_media_titles" }

type MediaRelation struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	FromType     string
	FromID       uuid.UUID `gorm:"type:uuid"`
	ToType       string
	ToID         uuid.UUID `gorm:"type:uuid"`
	RelationType string
	Provider     string
	Confidence   *float64
	CreatedAt    time.Time
}

func (MediaRelation) TableName() string { return "tb_media_relations" }

type MediaExternalRef struct {
	ID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	ScopeType   string
	ScopeID     uuid.UUID `gorm:"type:uuid"`
	Provider    string
	ExternalID  string
	ExternalURL string
	Confidence  *float64
	MatchedBy   string
	CreatedAt   time.Time
}

func (MediaExternalRef) TableName() string { return "tb_media_external_refs" }

type MediaCreator struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	Name         string
	SortName     string
	OriginalName string
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

func (MediaCreator) TableName() string { return "tb_media_creators" }

type MediaCreatorRole struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	CreatorID uuid.UUID `gorm:"type:uuid"`
	ScopeType string
	ScopeID   uuid.UUID `gorm:"type:uuid"`
	Role      string
	Provider  string
	CreatedAt time.Time
}

func (MediaCreatorRole) TableName() string { return "tb_media_creator_roles" }

type MediaConsumptionEvent struct {
	ID              uuid.UUID `gorm:"type:uuid;primaryKey"`
	MediaItemID     uuid.UUID `gorm:"type:uuid"`
	EventType       string
	EventAt         time.Time
	SourceKind      string
	SourceEventID   string
	Unit            string
	Position        *float64
	Total           *float64
	ProgressPercent *float64
	Rating          *float64
	RatingScale     *float64
	Note            string
	RawFileID       *uuid.UUID `gorm:"type:uuid"`
	CreatedAt       time.Time
}

func (MediaConsumptionEvent) TableName() string { return "tb_media_consumption_events" }

type MediaProgress struct {
	MediaItemID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	Status               string
	Unit                 string
	Position             *float64
	Total                *float64
	ProgressPercent      *float64
	StartedOnValue       *time.Time `gorm:"column:started_on_value;type:date"`
	StartedOnPrecision   string
	LastUpdateAt         *time.Time
	CompletedOnValue     *time.Time `gorm:"column:completed_on_value;type:date"`
	CompletedOnPrecision string
	PlayCount            int
	ReadingTimeSeconds   *int
	HiddenFromContinue   bool
	SourceKind           string
	UpdatedAt            time.Time
}

func (MediaProgress) TableName() string { return "tb_media_progress" }

type MediaStateHistory struct {
	ID                   uuid.UUID `gorm:"type:uuid;primaryKey"`
	MediaItemID          uuid.UUID `gorm:"type:uuid"`
	SourceKind           string
	SourceEventID        string
	ObservedAt           time.Time
	EffectiveAt          *time.Time
	TimeBasis            string
	ChangeKind           string
	StateFingerprint     string
	Status               string
	Unit                 string
	Position             *float64
	Total                *float64
	ProgressPercent      *float64
	Rating               *float64
	RatingScale          *float64
	Note                 string
	RepeatCount          int
	StartedOnValue       *time.Time `gorm:"type:date"`
	StartedOnPrecision   string
	CompletedOnValue     *time.Time `gorm:"type:date"`
	CompletedOnPrecision string
	EffectiveOnValue     *time.Time `gorm:"type:date"`
	EffectiveOnPrecision string
	ProviderRecordedAt   *time.Time
	RawFileID            *uuid.UUID `gorm:"type:uuid"`
	CreatedAt            time.Time
}

func (MediaStateHistory) TableName() string { return "tb_media_state_history" }

type MediaList struct {
	ID            uuid.UUID `gorm:"type:uuid;primaryKey"`
	Name          string
	ListKind      string
	SourceKind    string
	ExternalRefID *uuid.UUID `gorm:"type:uuid"`
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

func (MediaList) TableName() string { return "tb_media_lists" }

type MediaListItem struct {
	ID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	ListID      uuid.UUID `gorm:"type:uuid"`
	MediaItemID uuid.UUID `gorm:"type:uuid"`
	Position    *float64
	CreatedAt   time.Time
}

func (MediaListItem) TableName() string { return "tb_media_list_items" }

type MediaResolutionTask struct {
	ID             uuid.UUID `gorm:"type:uuid;primaryKey"`
	TaskType       string
	Status         string
	CandidatesJSON json.RawMessage `gorm:"column:candidates_json;type:jsonb"`
	ResolutionJSON json.RawMessage `gorm:"column:resolution_json;type:jsonb"`
	CreatedAt      time.Time
	ResolvedAt     *time.Time
}

func (MediaResolutionTask) TableName() string { return "tb_media_resolution_tasks" }

// MediaMatchingDecision is an append-only, agent-applied choice for one
// provider identity. It is separate from the old resolution-task table: a
// decision is consumed by imports and remains effective after replay or a
// bridge refresh, without creating a human-facing inbox.
type MediaMatchingDecision struct {
	ID                 uuid.UUID `gorm:"type:uuid;primaryKey"`
	Provider           string
	ExternalID         string
	SourceItemID       uuid.UUID `gorm:"type:uuid"`
	TargetItemID       uuid.UUID `gorm:"type:uuid"`
	DecisionKind       string
	PreviousMatchedBy  string
	PreviousConfidence *float64
	CreatedAt          time.Time
}

func (MediaMatchingDecision) TableName() string { return "tb_media_matching_decisions" }

type MediaSyncState struct {
	ID            uuid.UUID       `gorm:"type:uuid;primaryKey"`
	ConnectorID   string          `gorm:"uniqueIndex"`
	CursorJSON    json.RawMessage `gorm:"column:cursor_json;type:jsonb"`
	Status        string
	LastError     *string
	LastFetchedAt *time.Time
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

func (MediaSyncState) TableName() string { return "tb_media_sync_state" }

type MediaSyncRun struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	ConnectorID  string
	Status       string
	StartedAt    time.Time
	FinishedAt   *time.Time
	ErrorMessage *string
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

func (MediaSyncRun) TableName() string { return "tb_media_sync_runs" }
