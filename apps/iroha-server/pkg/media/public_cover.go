package media

import (
	"github.com/google/uuid"
)

// PublicCover returns the stored cover URL of the item the public export would
// publish, and false for anything it would not. The public cover route asks
// this instead of trusting an id: an id outside the published parts must look
// exactly like an id that does not exist.
func (s *Service) PublicCover(id uuid.UUID) (string, bool, error) {
	var coverURL string
	err := s.db.Table("tb_media_items AS item").
		Select("coalesce(item.cover_image_url, '')").
		Joins("JOIN tb_media_progress AS progress ON progress.media_item_id = item.id").
		Where("item.id = ?", id).
		Where("(("+publicBookSQL+") OR (item.media_type IN ? AND "+publicFamilySQL+"))", publicCoverMediaTypes()).
		Scan(&coverURL).Error
	if err != nil {
		return "", false, err
	}
	return coverURL, coverURL != "", nil
}
