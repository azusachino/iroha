// Source receipts recorded per upload.
package rawfiles

import (
	"encoding/json"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"gorm.io/gorm"
)

// receiptInput is one receipt's provenance. Empty values fall back to the raw
// file's own source kind and a full-snapshot ingestion mode; ordering basis is
// empty for a page that proves nothing about ordering.
type receiptInput struct {
	SourceKind    string
	UploadedVia   string
	InstanceKey   string
	IngestionMode string
	OrderingBasis string
	ObservedAt    *time.Time
	ReceivedAt    time.Time
}

func (s *Service) recordReceipt(rawFile models.RawFile, input receiptInput) (models.SourceReceipt, error) {
	sourceKind := input.SourceKind
	if sourceKind == "" {
		sourceKind = rawFile.SourceKind
	}
	instanceKey := input.InstanceKey
	if instanceKey == "" {
		instanceKey = input.UploadedVia
	}
	if instanceKey == "" {
		instanceKey = "unknown"
	}
	ingestionMode := input.IngestionMode
	if ingestionMode == "" {
		ingestionMode = IngestionModeFullSnapshot
	}
	now := input.ReceivedAt.UTC()
	instanceID, err := ids.New()
	if err != nil {
		return models.SourceReceipt{}, err
	}
	receiptID, err := ids.New()
	if err != nil {
		return models.SourceReceipt{}, err
	}
	receipt := models.SourceReceipt{
		ID:               receiptID,
		SourceInstanceID: instanceID,
		RawFileID:        rawFile.ID,
		SourceKind:       sourceKind,
		IngestionMode:    ingestionMode,
		ScopeJSON:        json.RawMessage(`{}`),
		OrderingBasis:    input.OrderingBasis,
		ObservedAt:       input.ObservedAt,
		ReceivedAt:       now,
		CreatedAt:        now,
	}
	err = s.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec(`insert into tb_source_instances (id, provider, instance_key, display_name, created_at, updated_at)
values (?, ?, ?, '', ?, ?)
on conflict (provider, instance_key) do nothing`, instanceID, sourceKind, instanceKey, now, now).Error; err != nil {
			return err
		}
		var instance models.SourceInstance
		if err := tx.Where("provider = ? and instance_key = ?", sourceKind, instanceKey).First(&instance).Error; err != nil {
			return err
		}
		receipt.SourceInstanceID = instance.ID
		return tx.Create(&receipt).Error
	})
	if err != nil {
		return models.SourceReceipt{}, err
	}
	return receipt, nil
}

func timePtrOrNow(value, fallback time.Time) *time.Time {
	if value.IsZero() {
		value = fallback
	}
	return &value
}
