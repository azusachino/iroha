// Intake payloads, jobs, schedules and tasks.
package models

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

type IntakePayload struct {
	ID            uuid.UUID `gorm:"type:uuid;primaryKey"`
	SourceKind    string
	SourceActor   string
	SourceEventID string
	ContentType   string
	SHA256        string `gorm:"column:sha256"`
	SizeBytes     int64
	StoragePath   string
	PayloadJSON   *json.RawMessage `gorm:"column:payload_json;type:jsonb"`
	ReceivedAt    time.Time
	ParsedAt      *time.Time
	CreatedAt     time.Time
}

func (IntakePayload) TableName() string {
	return "tb_intake_payloads"
}

type Job struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	Kind         string
	Status       string
	Priority     int
	PayloadJSON  json.RawMessage `gorm:"column:payload_json;type:jsonb"`
	Attempts     int
	MaxAttempts  int
	RunAfter     time.Time
	LockedBy     *string
	LockedAt     *time.Time
	ErrorMessage *string
	StartedAt    *time.Time
	FinishedAt   *time.Time
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

func (Job) TableName() string {
	return "tb_jobs"
}

type JobSchedule struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey"`
	Kind         string
	Enabled      bool
	ScheduleKind string
	ScheduleExpr string
	PayloadJSON  json.RawMessage `gorm:"column:payload_json;type:jsonb"`
	NextRunAt    *time.Time
	LastRunAt    *time.Time
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

func (JobSchedule) TableName() string {
	return "tb_job_schedules"
}

type Task struct {
	ID          uuid.UUID `gorm:"type:uuid;primaryKey"`
	Title       string
	Notes       string
	Status      string
	DueDate     *time.Time `gorm:"column:due_date;type:date"`
	Priority    int
	Source      string
	CompletedAt *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (Task) TableName() string {
	return "tb_tasks"
}
