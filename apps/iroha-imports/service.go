package imports

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	coreimports "github.com/azusachino/iroha/apps/iroha-core/imports"
	provider "github.com/azusachino/iroha/apps/iroha-core/provider/v1"
	providerregistry "github.com/azusachino/iroha/apps/iroha-providers/registry"
	"github.com/azusachino/iroha/apps/iroha-runtime/cache"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/jobs"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	StatusQueued    = "queued"
	StatusParsing   = "parsing"
	StatusCompleted = "completed"
	StatusFailed    = "failed"

	mediaWorkKind     = "media"
	mediaItemRole     = "primary"
	mediaListKind     = "library"
	mediaScopeType    = "item"
	mediaUnknownValue = "unknown"
)

// DefaultParserVersion identifies the current parser build. A completed
// import at a different version triggers a replay into a new interpretation
// snapshot rather than a duplicate append; bump this when parser semantics
// change.
const DefaultParserVersion = coreimports.DefaultParserVersion

type Enqueuer interface {
	EnqueueTx(tx *gorm.DB, kind string, payload any) (models.Job, error)
}

type Service struct {
	db            *gorm.DB
	logger        *slog.Logger
	parserVersion string
	enqueuer      Enqueuer
	cacheClient   *cache.Client
	providers     *provider.Registry
	mediaBridge   MediaRefBridge
	timezone      string
}

type CreateInput struct {
	RawFileID  string
	ParserKind string
	SyncRunID  *uuid.UUID
}

func NewService(db *gorm.DB, logger *slog.Logger, parserVersion string, enqueuer Enqueuer, cacheClient *cache.Client) *Service {
	providers, err := providerregistry.New()
	if err != nil {
		panic(fmt.Sprintf("build provider registry: %v", err))
	}
	return NewServiceWithRegistry(db, logger, parserVersion, enqueuer, cacheClient, providers)
}

func NewServiceWithRegistry(db *gorm.DB, logger *slog.Logger, parserVersion string, enqueuer Enqueuer, cacheClient *cache.Client, providers *provider.Registry) *Service {
	return NewServiceWithRegistryAndBridge(db, logger, parserVersion, enqueuer, cacheClient, providers, nil)
}

func NewServiceWithRegistryAndBridge(db *gorm.DB, logger *slog.Logger, parserVersion string, enqueuer Enqueuer, cacheClient *cache.Client, providers *provider.Registry, mediaBridge MediaRefBridge) *Service {
	if parserVersion == "" {
		parserVersion = DefaultParserVersion
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &Service{db: db, logger: logger, parserVersion: parserVersion, enqueuer: enqueuer, cacheClient: cacheClient, providers: providers, mediaBridge: mediaBridge}
}

// WithTimezone sets the effective IANA timezone passed to providers for
// calendar boundaries such as coverage windows.
func (s *Service) WithTimezone(name string) *Service {
	s.timezone = name
	return s
}

func (s *Service) Create(input CreateInput) (models.ImportJob, error) {
	rawFileID, err := ids.Decode(ids.RawFilePrefix, input.RawFileID)
	if err != nil {
		return models.ImportJob{}, err
	}

	if err := s.ensureRawFileExists(rawFileID); err != nil {
		return models.ImportJob{}, err
	}

	var jobKind string
	switch input.ParserKind {
	case coreimports.KindAppleHealthExport, coreimports.KindHealthAutoExport:
		jobKind = jobs.KindAppleImportParse
	case coreimports.KindGPX:
		jobKind = jobs.KindGPXImportParse
	case coreimports.KindAniList, coreimports.KindAniListActivity, coreimports.KindBangumi, coreimports.KindDrifter:
		jobKind = jobs.KindMediaIntakeParse
	default:
		return models.ImportJob{}, fmt.Errorf("unsupported parser kind: %s", input.ParserKind)
	}

	id, err := ids.New()
	if err != nil {
		return models.ImportJob{}, err
	}

	job := models.ImportJob{
		ID:            id,
		RawFileID:     rawFileID,
		Status:        StatusQueued,
		ParserKind:    input.ParserKind,
		ParserVersion: s.parserVersion,
		SyncRunID:     input.SyncRunID,
		CreatedAt:     time.Now().UTC(),
	}

	err = s.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&job).Error; err != nil {
			return err
		}

		payload := map[string]any{
			"import_job_id": job.ID.String(),
		}
		if _, err := s.enqueuer.EnqueueTx(tx, jobKind, payload); err != nil {
			s.logger.Error("enqueue import job", "job_id", job.ID.String(), "error", err)
			return err
		}
		return nil
	})
	if err != nil {
		return models.ImportJob{}, err
	}

	return job, nil
}

func (s *Service) List(limit int) ([]models.ImportJob, error) {
	var jobs []models.ImportJob
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	err := s.db.Order("created_at desc").Limit(limit).Find(&jobs).Error
	return jobs, err
}

func (s *Service) Get(id string) (models.ImportJob, bool, error) {
	decoded, err := ids.Decode(ids.ImportPrefix, id)
	if err != nil {
		return models.ImportJob{}, false, err
	}
	return s.getByUUID(decoded)
}

func (s *Service) ProcessAsync(jobID uuid.UUID) {
	if err := s.ProcessContext(context.Background(), jobID); err != nil {
		s.logger.Error("process import job", "job_id", jobID.String(), "error", err)
	}
}

func (s *Service) Process(jobID uuid.UUID) error {
	return s.ProcessContext(context.Background(), jobID)
}
