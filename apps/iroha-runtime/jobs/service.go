package jobs

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	StatusQueued    = "queued"
	StatusRunning   = "running"
	StatusCompleted = "completed"
	StatusFailed    = "failed"
	StatusCanceled  = "canceled"

	KindAppleImportParse      = "apple_import_parse"
	KindGPXImportParse        = "gpx_import_parse"
	KindFITImportParse        = "fit_import_parse"
	KindTCXImportParse        = "tcx_import_parse"
	KindStravaImportParse     = "strava_import_parse"
	KindMediaIntakeParse      = "media_intake_parse"
	KindMediaConnectorSync    = "media_connector_sync"
	KindMediaSyncAniList      = "media_sync_anilist"
	KindMediaSyncBangumi      = "media_sync_bangumi"
	KindMediaSyncDrifter      = "media_sync_drifter"
	KindMediaBridgeRefresh    = "media_bridge_refresh"
	KindHealthFullDumpRequest = "health_full_dump_request"
	KindProjectionRefresh     = "projection_refresh"
	KindPublicSummaryRefresh  = "public_summary_refresh"
	KindParserReprocess       = "parser_reprocess"
	KindGeocodeRefresh        = "geocode_refresh"
	KindRawFilePurge          = "raw_file_purge"

	ScheduleKindInterval = "interval"
	ScheduleKindManual   = "manual"

	DefaultMaxAttempts  = 3
	DefaultLimit        = 50
	DefaultLeaseTimeout = 5 * time.Minute
)

var (
	ErrNoJobAvailable = errors.New("no job available")
	ErrUnknownJobKind = errors.New("unknown job kind")
	ErrClaimLost      = errors.New("job claim lost")
	ErrClaimRequired  = errors.New("job claim required")
)

type Handler func(context.Context, models.Job) error

// Claim identifies one ownership generation of a durable job. Attempts is
// monotonic and therefore fences a worker even if a lease is reassigned to
// another worker with the same job ID.
type Claim struct {
	JobID    uuid.UUID
	WorkerID string
	Attempt  int
}

func ClaimFor(job models.Job, workerID string) Claim {
	return Claim{JobID: job.ID, WorkerID: workerID, Attempt: job.Attempts}
}

func (c Claim) matches(job models.Job) bool {
	return job.ID == c.JobID && job.Status == StatusRunning &&
		job.Attempts == c.Attempt && job.LockedBy != nil && *job.LockedBy == c.WorkerID
}

type Service struct {
	db       *gorm.DB
	logger   *slog.Logger
	handlers map[string]Handler
}

type EnqueueInput struct {
	Kind        string
	Payload     any
	Priority    int
	MaxAttempts int
	RunAfter    time.Time
}

type ScheduleInput struct {
	Kind         string
	ScheduleKind string
	ScheduleExpr string
	Payload      any
	NextRunAt    *time.Time
	Enabled      bool
}

type ListFilters struct {
	Kind   string
	Kinds  []string
	Status string
	Limit  int
}

func NewService(db *gorm.DB, logger *slog.Logger, handlers map[string]Handler) *Service {
	if logger == nil {
		logger = slog.Default()
	}
	if handlers == nil {
		handlers = map[string]Handler{}
	}
	return &Service{db: db, logger: logger, handlers: handlers}
}

func (s *Service) Enqueue(input EnqueueInput) (models.Job, error) {
	return s.EnqueueTx(nil, input)
}

func (s *Service) EnqueueTx(tx *gorm.DB, input EnqueueInput) (models.Job, error) {
	if input.Kind == "" {
		return models.Job{}, fmt.Errorf("job kind is required")
	}

	payload, err := marshalPayload(input.Payload)
	if err != nil {
		return models.Job{}, err
	}

	id, err := ids.New()
	if err != nil {
		return models.Job{}, err
	}

	now := time.Now().UTC()
	runAfter := input.RunAfter
	if runAfter.IsZero() {
		runAfter = now
	}
	maxAttempts := input.MaxAttempts
	if maxAttempts <= 0 {
		maxAttempts = DefaultMaxAttempts
	}

	job := models.Job{
		ID:          id,
		Kind:        input.Kind,
		Status:      StatusQueued,
		Priority:    input.Priority,
		PayloadJSON: payload,
		MaxAttempts: maxAttempts,
		RunAfter:    runAfter.UTC(),
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	db := s.db
	if tx != nil {
		db = tx
	}

	if err := db.Create(&job).Error; err != nil {
		return models.Job{}, err
	}
	s.logger.Info("enqueued job", "job_id", job.ID.String(), "kind", job.Kind, "run_after", job.RunAfter)
	return job, nil
}

func (s *Service) List(filters ListFilters) ([]models.Job, error) {
	limit := filters.Limit
	if limit <= 0 || limit > 100 {
		limit = DefaultLimit
	}
	query := s.db.Model(&models.Job{})
	if len(filters.Kinds) > 0 {
		query = query.Where("kind in ?", filters.Kinds)
	} else if filters.Kind != "" {
		query = query.Where("kind = ?", filters.Kind)
	}
	if filters.Status != "" {
		query = query.Where("status = ?", filters.Status)
	}
	var result []models.Job
	if err := query.Order("created_at desc").Limit(limit).Find(&result).Error; err != nil {
		return nil, err
	}
	return result, nil
}

func (s *Service) Get(id uuid.UUID) (models.Job, bool, error) {
	var job models.Job
	result := s.db.First(&job, "id = ?", id)
	if result.Error != nil {
		if errors.Is(result.Error, gorm.ErrRecordNotFound) {
			return models.Job{}, false, nil
		}
		return models.Job{}, false, result.Error
	}
	return job, true, nil
}
