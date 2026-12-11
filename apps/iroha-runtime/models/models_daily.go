// Daily summaries and metrics.
package models

import (
	"time"

	"github.com/google/uuid"
)

type DailySummary struct {
	ID                    uuid.UUID `gorm:"type:uuid;primaryKey"`
	Day                   time.Time `gorm:"type:date"`
	MoveKcal              float64
	MoveGoalKcal          float64
	ExerciseMin           float64
	ExerciseGoalMin       float64
	StandHours            float64
	StandGoalHours        float64
	Source                string
	FirstRawFileID        uuid.UUID `gorm:"type:uuid"`
	CreatedAt             time.Time
	UpdatedAt             time.Time
	SelectedObservationID *uuid.UUID `gorm:"type:uuid"`
}

func (DailySummary) TableName() string {
	return "tb_daily_summaries"
}

type DailySummaryObservation struct {
	ID              uuid.UUID `gorm:"type:uuid;primaryKey"`
	DailySummaryID  uuid.UUID `gorm:"type:uuid"`
	Day             time.Time `gorm:"type:date"`
	MoveKcal        float64
	MoveGoalKcal    float64
	ExerciseMin     float64
	ExerciseGoalMin float64
	StandHours      float64
	StandGoalHours  float64
	Source          string
	MatchStatus     string
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

func (DailySummaryObservation) TableName() string { return "tb_daily_summary_observations" }

type DailyMetric struct {
	ID                    uuid.UUID `gorm:"type:uuid;primaryKey"`
	Day                   time.Time `gorm:"type:date"`
	Metric                string
	Value                 float64
	Unit                  string
	Source                string
	FirstRawFileID        uuid.UUID `gorm:"type:uuid"`
	CreatedAt             time.Time
	UpdatedAt             time.Time
	SelectedObservationID *uuid.UUID `gorm:"type:uuid"`
}

func (DailyMetric) TableName() string {
	return "tb_daily_metrics"
}

type DailyMetricObservation struct {
	ID            uuid.UUID `gorm:"type:uuid;primaryKey"`
	DailyMetricID uuid.UUID `gorm:"type:uuid"`
	Day           time.Time `gorm:"type:date"`
	Metric        string
	Value         float64
	Unit          string
	Source        string
	Reducer       string
	MatchStatus   string
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

func (DailyMetricObservation) TableName() string { return "tb_daily_metric_observations" }
