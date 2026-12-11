// Private on-disk permissions and durable file writes.
package rawfiles

import (
	"io/fs"
	"os"
	"path/filepath"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
)

// restore brings a purged raw file back when identical bytes arrive again: the
// row is kept by sha256, so without this a purged import could never be
// retried. write stores the bytes at the row's original path.
func (s *Service) restore(rawFile *models.RawFile, write func(path string) error) error {
	if err := s.ensureStorageDir(filepath.Dir(rawFile.StoragePath)); err != nil {
		return err
	}
	if err := write(rawFile.StoragePath); err != nil {
		return err
	}
	if err := s.db.Model(&models.RawFile{}).Where("id = ?", rawFile.ID).Update("purged_at", nil).Error; err != nil {
		_ = os.Remove(rawFile.StoragePath)
		return err
	}
	rawFile.PurgedAt = nil
	return nil
}

// restrictRawFiles makes raw-files and everything already under it private.
// Evidence written before the permission hardening kept 0755/0644 modes.
// Symlinks are skipped, so a link cannot redirect a chmod outside the tree.
func restrictRawFiles(root string) error {
	if err := ensurePrivateDir(root); err != nil {
		return err
	}
	return filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.Type()&fs.ModeSymlink != 0 {
			return nil
		}
		mode := fs.FileMode(privateFileMode)
		if d.IsDir() {
			mode = privateDirMode
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		if info.Mode().Perm() == mode {
			return nil
		}
		return os.Chmod(path, mode)
	})
}

func ensurePrivateDir(path string) error {
	if err := os.MkdirAll(path, privateDirMode); err != nil {
		return err
	}
	return os.Chmod(path, privateDirMode)
}

func (s *Service) ensureStorageDir(path string) error {
	if err := ensurePrivateDir(filepath.Join(s.dataDir, "raw-files")); err != nil {
		return err
	}
	return ensurePrivateDir(path)
}

func storePrivateUpload(source, destination string) error {
	if err := os.Rename(source, destination); err != nil {
		return err
	}
	if err := os.Chmod(destination, privateFileMode); err != nil {
		_ = os.Remove(destination)
		return err
	}
	return nil
}

func writePrivateSnapshot(path string, body []byte) error {
	if err := os.WriteFile(path, body, privateFileMode); err != nil {
		_ = os.Remove(path)
		return err
	}
	if err := os.Chmod(path, privateFileMode); err != nil {
		_ = os.Remove(path)
		return err
	}
	return nil
}
