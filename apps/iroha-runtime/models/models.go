package models

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type RawFile struct {
	ID               uuid.UUID `gorm:"type:uuid;primaryKey"`
	SHA256           string    `gorm:"column:sha256"`
	OriginalFilename string
	ContentType      string
	SizeBytes        int64
	StoragePath      string
	SourceKind       string
	UploadedVia      string
	ObservedAt       *time.Time
	CreatedAt        time.Time
	PurgedAt         *time.Time
	ReceiptID        *uuid.UUID `gorm:"-"`
}

func (RawFile) TableName() string {
	return "tb_raw_files"
}

type SourceInstance struct {
	ID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	Provider    string
	InstanceKey string
	DisplayName string
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (SourceInstance) TableName() string { return "tb_source_instances" }

type SourceReceipt struct {
	ID               uuid.UUID `gorm:"type:uuid;primaryKey"`
	SourceInstanceID uuid.UUID `gorm:"type:uuid"`
	RawFileID        uuid.UUID `gorm:"type:uuid"`
	SourceKind       string
	IngestionMode    string
	ScopeJSON        json.RawMessage `gorm:"column:scope_json;type:jsonb"`
	OrderingBasis    string
	ObservedAt       *time.Time
	ReceivedAt       time.Time
	CreatedAt        time.Time
}

func (SourceReceipt) TableName() string { return "tb_source_receipts" }

type SourceCoverageAssertion struct {
	ID               uuid.UUID  `gorm:"type:uuid;primaryKey"`
	SourceInstanceID uuid.UUID  `gorm:"type:uuid"`
	SourceReceiptID  *uuid.UUID `gorm:"type:uuid"`
	ImportSnapshotID *uuid.UUID `gorm:"type:uuid"`
	Category         string
	ScopeJSON        json.RawMessage `gorm:"column:scope_json;type:jsonb"`
	IntervalStart    time.Time
	IntervalEnd      time.Time
	Timezone         string
	IngestionMode    string
	Completeness     string
	RecordedAt       time.Time
	CreatedAt        time.Time
}

func (SourceCoverageAssertion) TableName() string { return "tb_source_coverage_assertions" }

type ImportJob struct {
	ID            uuid.UUID `gorm:"type:uuid;primaryKey"`
	RawFileID     uuid.UUID `gorm:"type:uuid"`
	Status        string
	ParserKind    string
	ParserVersion string
	SyncRunID     *uuid.UUID `gorm:"type:uuid"`
	ErrorMessage  *string
	StartedAt     *time.Time
	FinishedAt    *time.Time
	CreatedAt     time.Time
}

func (ImportJob) TableName() string {
	return "tb_import_jobs"
}

type Activity struct {
	ID                    uuid.UUID `gorm:"type:uuid;primaryKey"`
	SportType             string
	Title                 string
	TitleOrigin           string `gorm:"default:unknown"`
	StartedAt             time.Time
	EndedAt               *time.Time
	Timezone              string
	DistanceM             *float64
	DurationS             *int
	MovingTimeS           *int
	ElevationGainM        *float64
	AvgHR                 *int
	MaxHR                 *int
	AvgPaceSPerKM         *float64
	CaloriesKcal          *float64
	SourceKind            string
	SourceActivityID      string
	FirstRawFileID        uuid.UUID `gorm:"type:uuid"`
	CreatedAt             time.Time
	UpdatedAt             time.Time
	SelectedObservationID *uuid.UUID `gorm:"type:uuid"`
}

func (Activity) TableName() string {
	return "tb_activities"
}

type SourceObservation struct {
	ID                  uuid.UUID `gorm:"type:uuid;primaryKey"`
	SourceInstanceID    uuid.UUID `gorm:"type:uuid"`
	Provider            string
	SourceKind          string
	SourceKey           string
	ContentHash         string
	RawFileID           uuid.UUID  `gorm:"type:uuid"`
	FirstSeenSnapshotID *uuid.UUID `gorm:"type:uuid"`
	LastSeenSnapshotID  *uuid.UUID `gorm:"type:uuid"`
	CreatedAt           time.Time
	UpdatedAt           time.Time
}

func (SourceObservation) TableName() string { return "tb_source_observations" }

type SourceObservationReceipt struct {
	SourceInstanceID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	SourceObservationID uuid.UUID `gorm:"type:uuid;primaryKey"`
	SourceReceiptID     uuid.UUID `gorm:"type:uuid;primaryKey"`
	ImportSnapshotID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	ContentHash         string
	CreatedAt           time.Time
}

func (SourceObservationReceipt) TableName() string { return "tb_source_observation_receipts" }

type ActivityObservation struct {
	ID               uuid.UUID `gorm:"type:uuid;primaryKey"`
	ActivityID       uuid.UUID `gorm:"type:uuid"`
	SourceActivityID string
	SportType        string
	Title            string
	TitleOrigin      string `gorm:"default:unknown"`
	StartedAt        time.Time
	EndedAt          *time.Time
	DistanceM        *float64
	DurationS        *int
	MovingTimeS      *int
	ElevationGainM   *float64
	AvgHR            *int
	MaxHR            *int
	AvgPaceSPerKM    *float64
	CaloriesKcal     *float64
	MatchStatus      string
	MatchConfidence  *float64
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

func (ActivityObservation) TableName() string { return "tb_activity_observations" }

type ExternalRef struct {
	ID         uuid.UUID `gorm:"type:uuid;primaryKey"`
	ActivityID uuid.UUID `gorm:"type:uuid"`
	Provider   string
	ExternalID string
	RawFileID  uuid.UUID `gorm:"type:uuid"`
	CreatedAt  time.Time
}

func (ExternalRef) TableName() string {
	return "tb_external_refs"
}

type ActivityRoutePoint struct {
	ActivityID uuid.UUID `gorm:"type:uuid;primaryKey"`
	Seq        int       `gorm:"primaryKey"`
	Ts         *time.Time
	Lat        float64
	Lon        float64
	ElevationM *float64
	DistanceM  *float64
	SpeedMPS   *float64
	HeartRate  *int
}

func (ActivityRoutePoint) TableName() string {
	return "tb_activity_route_points"
}

type ActivitySampling struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	ActivityID   uuid.UUID `gorm:"type:uuid"`
	SamplingType string
	Ts           time.Time
	Value        float64
	Unit         string
}

func (ActivitySampling) TableName() string {
	return "tb_activity_samplings"
}

type ActivityLap struct {
	ID            uuid.UUID `gorm:"type:uuid;primaryKey"`
	ActivityID    uuid.UUID `gorm:"type:uuid"`
	LapNo         int
	StartTs       *time.Time
	EndTs         *time.Time
	DistanceM     *float64
	DurationS     *int
	AvgHR         *int
	AvgPaceSPerKM *float64
	CaloriesKcal  *float64
}

func (ActivityLap) TableName() string {
	return "tb_activity_laps"
}
