package rawfiles

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"mime/multipart"
	"os"
	"path/filepath"
	"regexp"
	"time"

	connector "github.com/azusachino/iroha/apps/iroha-core/connector/v1"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"gorm.io/gorm"
)

var safeNamePattern = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

const (
	IngestionModeFullSnapshot       = "full_snapshot"
	IngestionModeBoundedReplacement = "bounded_replacement"
	IngestionModeIncremental        = "incremental"

	privateDirMode  = 0o700
	privateFileMode = 0o600
)

type Service struct {
	db      *gorm.DB
	dataDir string
}

type CreateInput struct {
	File              multipart.File
	OriginalFilename  string
	ContentType       string
	SourceKind        string
	UploadedVia       string
	SourceInstanceKey string
	IngestionMode     string
	ObservedAt        *time.Time
}

func NewService(db *gorm.DB, dataDir string) (*Service, error) {
	// Resolve to an absolute path so the persisted storage_path is
	// independent of the process working directory. The import worker
	// (iroha-job) runs from a different CWD than the server and opens the
	// raw file by its stored path, so a relative path would not resolve.
	absDataDir, err := filepath.Abs(dataDir)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(absDataDir, 0o755); err != nil {
		return nil, err
	}
	if err := restrictRawFiles(filepath.Join(absDataDir, "raw-files")); err != nil {
		return nil, err
	}
	return &Service{db: db, dataDir: absDataDir}, nil
}

func (s *Service) Create(input CreateInput) (models.RawFile, bool, error) {
	now := time.Now().UTC()
	id, err := ids.New()
	if err != nil {
		return models.RawFile{}, false, err
	}

	tempDir := filepath.Join(s.dataDir, "tmp")
	if err := ensurePrivateDir(tempDir); err != nil {
		return models.RawFile{}, false, err
	}

	tempFile, err := os.CreateTemp(tempDir, "raw-*")
	if err != nil {
		return models.RawFile{}, false, err
	}
	tempPath := tempFile.Name()
	defer func() { _ = os.Remove(tempPath) }()

	hasher := sha256.New()
	size, copyErr := io.Copy(io.MultiWriter(tempFile, hasher), input.File)
	closeErr := tempFile.Close()
	if copyErr != nil {
		return models.RawFile{}, false, copyErr
	}
	if closeErr != nil {
		return models.RawFile{}, false, closeErr
	}

	hash := hex.EncodeToString(hasher.Sum(nil))
	existing, found, err := s.findByHash(hash)
	if err != nil {
		return models.RawFile{}, false, err
	}
	if found {
		if existing.PurgedAt != nil {
			if err := s.restore(&existing, func(path string) error { return storePrivateUpload(tempPath, path) }); err != nil {
				return models.RawFile{}, false, err
			}
		}
		receipt, receiptErr := s.recordReceipt(existing, receiptInput{
			SourceKind: input.SourceKind, UploadedVia: input.UploadedVia, InstanceKey: input.SourceInstanceKey,
			IngestionMode: input.IngestionMode, ObservedAt: input.ObservedAt, ReceivedAt: now,
		})
		if receiptErr != nil {
			return models.RawFile{}, false, receiptErr
		}
		existing.ReceiptID = &receipt.ID
		return existing, true, nil
	}

	storagePath := s.storagePath(now, id.String(), input.OriginalFilename)
	if err := s.ensureStorageDir(filepath.Dir(storagePath)); err != nil {
		return models.RawFile{}, false, err
	}
	if err := storePrivateUpload(tempPath, storagePath); err != nil {
		return models.RawFile{}, false, err
	}

	rawFile := models.RawFile{
		ID:               id,
		SHA256:           hash,
		OriginalFilename: input.OriginalFilename,
		ContentType:      input.ContentType,
		SizeBytes:        size,
		StoragePath:      storagePath,
		SourceKind:       input.SourceKind,
		UploadedVia:      input.UploadedVia,
		CreatedAt:        now,
	}

	if err := s.db.Create(&rawFile).Error; err != nil {
		_ = os.Remove(storagePath)
		if existing, found, findErr := s.findByHash(hash); findErr == nil && found {
			receipt, receiptErr := s.recordReceipt(existing, receiptInput{
				SourceKind: input.SourceKind, UploadedVia: input.UploadedVia, InstanceKey: input.SourceInstanceKey,
				IngestionMode: input.IngestionMode, ObservedAt: input.ObservedAt, ReceivedAt: now,
			})
			if receiptErr != nil {
				return models.RawFile{}, false, receiptErr
			}
			existing.ReceiptID = &receipt.ID
			return existing, true, nil
		}
		return models.RawFile{}, false, err
	}
	receipt, err := s.recordReceipt(rawFile, receiptInput{
		SourceKind: input.SourceKind, UploadedVia: input.UploadedVia, InstanceKey: input.SourceInstanceKey,
		IngestionMode: input.IngestionMode, ObservedAt: input.ObservedAt, ReceivedAt: now,
	})
	if err != nil {
		_ = s.db.Delete(&models.RawFile{}, "id = ?", rawFile.ID).Error
		_ = os.Remove(storagePath)
		return models.RawFile{}, false, err
	}
	rawFile.ReceiptID = &receipt.ID

	return rawFile, false, nil
}

func (s *Service) StoreSnapshot(ctx context.Context, snapshot connector.Snapshot) (models.RawFile, error) {
	if err := ctx.Err(); err != nil {
		return models.RawFile{}, err
	}
	if snapshot.SourceKind == "" {
		return models.RawFile{}, errors.New("snapshot source kind is required")
	}
	if len(snapshot.Body) == 0 {
		return models.RawFile{}, errors.New("snapshot body is empty")
	}
	if snapshot.Filename == "" {
		snapshot.Filename = snapshot.SourceKind + ".json"
	}
	now := time.Now().UTC()
	hashBytes := sha256.Sum256(snapshot.Body)
	hash := hex.EncodeToString(hashBytes[:])
	existing, found, err := s.findByHash(hash)
	if err != nil {
		return models.RawFile{}, err
	}
	if found {
		if existing.PurgedAt != nil {
			if err := s.restore(&existing, func(path string) error { return writePrivateSnapshot(path, snapshot.Body) }); err != nil {
				return models.RawFile{}, err
			}
		}
		receipt, receiptErr := s.recordReceipt(existing, receiptInput{
			SourceKind: snapshot.SourceKind, UploadedVia: "connector", InstanceKey: snapshot.SourceInstanceKey,
			IngestionMode: snapshot.IngestionMode, OrderingBasis: snapshot.OrderingBasis,
			ObservedAt: timePtrOrNow(snapshot.ObservedAt, now), ReceivedAt: now,
		})
		if receiptErr != nil {
			return models.RawFile{}, receiptErr
		}
		existing.ReceiptID = &receipt.ID
		return existing, nil
	}
	id, err := ids.New()
	if err != nil {
		return models.RawFile{}, err
	}
	storagePath := s.storagePath(now, id.String(), snapshot.Filename)
	if err := s.ensureStorageDir(filepath.Dir(storagePath)); err != nil {
		return models.RawFile{}, err
	}
	if err := writePrivateSnapshot(storagePath, snapshot.Body); err != nil {
		return models.RawFile{}, err
	}
	rawFile := models.RawFile{
		ID:               id,
		SHA256:           hash,
		OriginalFilename: snapshot.Filename,
		ContentType:      snapshot.ContentType,
		SizeBytes:        int64(len(snapshot.Body)),
		StoragePath:      storagePath,
		SourceKind:       snapshot.SourceKind,
		UploadedVia:      "connector",
		ObservedAt:       timePtrOrNow(snapshot.ObservedAt, now),
		CreatedAt:        now,
	}
	if err := s.db.Create(&rawFile).Error; err != nil {
		_ = os.Remove(storagePath)
		if existing, found, findErr := s.findByHash(hash); findErr == nil && found {
			receipt, receiptErr := s.recordReceipt(existing, receiptInput{
				SourceKind: snapshot.SourceKind, UploadedVia: "connector", InstanceKey: snapshot.SourceInstanceKey,
				IngestionMode: snapshot.IngestionMode, OrderingBasis: snapshot.OrderingBasis,
				ObservedAt: timePtrOrNow(snapshot.ObservedAt, now), ReceivedAt: now,
			})
			if receiptErr != nil {
				return models.RawFile{}, receiptErr
			}
			existing.ReceiptID = &receipt.ID
			return existing, nil
		}
		return models.RawFile{}, err
	}
	receipt, err := s.recordReceipt(rawFile, receiptInput{
		SourceKind: snapshot.SourceKind, UploadedVia: "connector", InstanceKey: snapshot.SourceInstanceKey,
		IngestionMode: snapshot.IngestionMode, OrderingBasis: snapshot.OrderingBasis,
		ObservedAt: rawFile.ObservedAt, ReceivedAt: now,
	})
	if err != nil {
		_ = s.db.Delete(&models.RawFile{}, "id = ?", rawFile.ID).Error
		_ = os.Remove(storagePath)
		return models.RawFile{}, err
	}
	rawFile.ReceiptID = &receipt.ID
	return rawFile, nil
}
