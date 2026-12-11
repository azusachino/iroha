// Listing, lookup and storage-path helpers.
package rawfiles

import (
	"errors"
	"path/filepath"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"gorm.io/gorm"
)

func (s *Service) List(limit int) ([]models.RawFile, error) {
	var rawFiles []models.RawFile
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	err := s.db.Order("created_at desc").Limit(limit).Find(&rawFiles).Error
	return rawFiles, err
}

func (s *Service) Get(id string) (models.RawFile, bool, error) {
	decoded, err := ids.Decode(ids.RawFilePrefix, id)
	if err != nil {
		return models.RawFile{}, false, err
	}

	var rawFile models.RawFile
	err = s.db.First(&rawFile, "id = ?", decoded).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return models.RawFile{}, false, nil
	}
	if err != nil {
		return models.RawFile{}, false, err
	}
	return rawFile, true, nil
}

func (s *Service) findByHash(hash string) (models.RawFile, bool, error) {
	var rawFile models.RawFile
	err := s.db.First(&rawFile, "sha256 = ?", hash).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return models.RawFile{}, false, nil
	}
	if err != nil {
		return models.RawFile{}, false, err
	}
	return rawFile, true, nil
}

func (s *Service) storagePath(createdAt time.Time, id string, filename string) string {
	return filepath.Join(
		s.dataDir,
		"raw-files",
		createdAt.Format("2006"),
		createdAt.Format("01"),
		id,
		safeFilename(filename),
	)
}

func safeFilename(filename string) string {
	base := filepath.Base(filename)
	base = strings.TrimSpace(base)
	if base == "" || base == "." {
		return "upload.bin"
	}
	return safeNamePattern.ReplaceAllString(base, "_")
}
