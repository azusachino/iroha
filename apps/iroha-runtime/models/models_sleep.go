// Sleep sessions, observations and segments.
package models

import (
	"time"

	"github.com/google/uuid"
)

type SleepSession struct {
	ID                    uuid.UUID `gorm:"type:uuid;primaryKey"`
	WakeDate              time.Time `gorm:"type:date"`
	StartedAt             time.Time
	EndedAt               time.Time
	TimeInBedS            int
	AsleepS               int
	Efficiency            float64
	IsMainSleep           bool
	CoreS                 int
	DeepS                 int
	RemS                  int
	AwakeS                int
	UnspecifiedS          int
	Source                string
	FirstRawFileID        uuid.UUID `gorm:"type:uuid"`
	CreatedAt             time.Time
	UpdatedAt             time.Time
	SelectedObservationID *uuid.UUID `gorm:"type:uuid"`
}

func (SleepSession) TableName() string {
	return "tb_sleep_sessions"
}

type SleepObservation struct {
	ID              uuid.UUID `gorm:"type:uuid;primaryKey"`
	SleepSessionID  uuid.UUID `gorm:"type:uuid"`
	WakeDate        time.Time `gorm:"type:date"`
	StartedAt       time.Time
	EndedAt         time.Time
	TimeInBedS      int
	AsleepS         int
	Efficiency      float64
	IsMainSleep     bool
	CoreS           int
	DeepS           int
	RemS            int
	AwakeS          int
	UnspecifiedS    int
	Source          string
	MatchStatus     string
	MatchConfidence *float64
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

func (SleepObservation) TableName() string { return "tb_sleep_observations" }

type SleepSegment struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	SessionID uuid.UUID `gorm:"type:uuid"`
	Stage     string
	StartedAt time.Time
	EndedAt   time.Time
	Seq       int
}

func (SleepSegment) TableName() string {
	return "tb_sleep_segments"
}
