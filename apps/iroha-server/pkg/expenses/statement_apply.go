package expenses

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func (s *Service) applyStatementRow(tx *gorm.DB, statementID uuid.UUID, manifest StatementManifest, row StatementRow, now time.Time) (uuid.UUID, bool, error) {
	var previous models.ExpenseStatementRow
	previousErr := tx.Table("tb_expense_statement_rows as row").Joins("join tb_expense_statements as statement on statement.id = row.statement_id").Where("row.account_key = ? and row.source_kind = ? and row.transaction_id = ?", manifest.AccountKey, manifest.SourceKind, row.TransactionID).Order("statement.revision desc, statement.created_at desc").First(&previous).Error
	if previousErr != nil && !errors.Is(previousErr, gorm.ErrRecordNotFound) {
		return uuid.Nil, false, previousErr
	}
	if previousErr == nil && previous.RowFingerprint == statementRowFingerprint(row) && previous.TombstonedAt == nil {
		current := models.ExpenseStatementRow{ID: uuid.New(), StatementID: statementID, AccountKey: manifest.AccountKey, SourceKind: manifest.SourceKind, TransactionID: row.TransactionID, ExpenseID: previous.ExpenseID, RowFingerprint: previous.RowFingerprint, OccurredOn: row.OccurredOn, CreatedAt: now, UpdatedAt: now}
		return previous.ExpenseID, false, tx.Create(&current).Error
	}

	input := statementCreateInput(manifest, row, nil)
	normalized, fingerprint, err := NormalizeCreate(input)
	if err != nil {
		return uuid.Nil, false, err
	}
	var expense models.Expense
	if previousErr == nil {
		if err := tx.First(&expense, "id = ?", previous.ExpenseID).Error; err != nil {
			return uuid.Nil, false, err
		}
	} else {
		existingErr := tx.Where("account_key = ? and source_kind = ? and source_ref = ?", normalized.AccountKey, normalized.Source.Kind, normalized.Source.Ref).First(&expense).Error
		if existingErr == nil {
			return uuid.Nil, false, fmt.Errorf("%w: transaction %s already exists outside statement lineage", ErrSourceConflict, row.TransactionID)
		}
		if !errors.Is(existingErr, gorm.ErrRecordNotFound) {
			return uuid.Nil, false, existingErr
		}
		expenseID, err := ids.New()
		if err != nil {
			return uuid.Nil, false, err
		}
		expense = models.Expense{ID: expenseID, CreatedAt: now}
	}
	itemsJSON, err := json.Marshal([]Item{})
	if err != nil {
		return uuid.Nil, false, err
	}
	expense.OccurredOn, expense.AccountKey, expense.Kind, expense.Currency = normalized.OccurredOn, normalized.AccountKey, normalized.Kind, normalized.Currency
	expense.AmountMinor, expense.Category, expense.Merchant, expense.Note = normalized.AmountMinor, normalized.Category, normalized.Merchant, normalized.Note
	expense.ItemsJSON, expense.SourceKind, expense.SourceRef, expense.CreateFingerprint = itemsJSON, normalized.Source.Kind, normalized.Source.Ref, fingerprint
	expense.OriginalTransactionRef, expense.RefundOfExpenseID, expense.UpdatedAt, expense.DeletedAt = normalized.OriginalTransactionRef, normalized.RefundOfExpenseID, now, nil
	if err := tx.Save(&expense).Error; err != nil {
		return uuid.Nil, false, err
	}
	statementRow := models.ExpenseStatementRow{ID: uuid.New(), StatementID: statementID, AccountKey: manifest.AccountKey, SourceKind: manifest.SourceKind, TransactionID: row.TransactionID, ExpenseID: expense.ID, RowFingerprint: statementRowFingerprint(row), OccurredOn: row.OccurredOn, CreatedAt: now, UpdatedAt: now}
	return expense.ID, true, tx.Create(&statementRow).Error
}

func statementCreateInput(manifest StatementManifest, row StatementRow, refundOf *uuid.UUID) CreateInput {
	return CreateInput{OccurredOn: row.OccurredOn, AccountKey: manifest.AccountKey, Kind: row.Kind, RefundOfExpenseID: refundOf, OriginalTransactionRef: row.OriginalTransactionRef, Currency: row.Currency, AmountMinor: row.AmountMinor, Category: row.Category, Merchant: row.Merchant, Note: row.Note, Source: Source{Kind: manifest.SourceKind, Ref: row.TransactionID}}
}

func (s *Service) linkStatementRefund(tx *gorm.DB, manifest StatementManifest, row StatementRow, targetID uuid.UUID, now time.Time) (bool, error) {
	var expense models.Expense
	if err := tx.Where("account_key = ? and source_kind = ? and source_ref = ?", manifest.AccountKey, manifest.SourceKind, row.TransactionID).First(&expense).Error; err != nil {
		return false, err
	}
	if expense.RefundOfExpenseID != nil && *expense.RefundOfExpenseID == targetID {
		return false, nil
	}
	input := statementCreateInput(manifest, row, &targetID)
	_, fingerprint, err := NormalizeCreate(input)
	if err != nil {
		return false, err
	}
	result := tx.Model(&models.Expense{}).Where("id = ?", expense.ID).Updates(map[string]any{"refund_of_expense_id": targetID, "create_fingerprint": fingerprint, "updated_at": now})
	return result.RowsAffected == 1, result.Error
}

func (s *Service) tombstoneMissingStatementRows(tx *gorm.DB, statementID uuid.UUID, manifest StatementManifest, incoming map[string]struct{}, now time.Time) (int, error) {
	if manifest.Completeness != StatementCompletenessComplete {
		return 0, nil
	}
	type priorRow struct {
		ID            uuid.UUID  `gorm:"column:id"`
		TransactionID string     `gorm:"column:transaction_id"`
		ExpenseID     uuid.UUID  `gorm:"column:expense_id"`
		Fingerprint   string     `gorm:"column:row_fingerprint"`
		OccurredOn    time.Time  `gorm:"column:occurred_on"`
		TombstonedAt  *time.Time `gorm:"column:tombstoned_at"`
	}
	var candidates []priorRow
	if err := tx.Table("tb_expense_statement_rows as row").Select("row.id, row.transaction_id, row.expense_id, row.row_fingerprint, row.occurred_on, row.tombstoned_at").Joins("join tb_expense_statements as statement on statement.id = row.statement_id").Where("row.account_key = ? and row.source_kind = ? and row.occurred_on >= ? and row.occurred_on < ?", manifest.AccountKey, manifest.SourceKind, manifest.PeriodFrom, manifest.PeriodTo).Order("row.transaction_id, statement.revision desc, statement.created_at desc").Scan(&candidates).Error; err != nil {
		return 0, err
	}
	seen := map[string]struct{}{}
	tombstoned := 0
	for _, candidate := range candidates {
		if _, exists := seen[candidate.TransactionID]; exists {
			continue
		}
		seen[candidate.TransactionID] = struct{}{}
		if _, exists := incoming[candidate.TransactionID]; exists || candidate.TombstonedAt != nil {
			continue
		}
		result := tx.Model(&models.Expense{}).Where("id = ? and deleted_at is null", candidate.ExpenseID).Updates(map[string]any{"deleted_at": now, "updated_at": now})
		if result.Error != nil {
			return tombstoned, result.Error
		}
		if result.RowsAffected == 1 {
			tombstoned++
		}
		tombstone := models.ExpenseStatementRow{ID: uuid.New(), StatementID: statementID, AccountKey: manifest.AccountKey, SourceKind: manifest.SourceKind, TransactionID: candidate.TransactionID, ExpenseID: candidate.ExpenseID, RowFingerprint: candidate.Fingerprint, OccurredOn: candidate.OccurredOn, TombstonedAt: &now, CreatedAt: now, UpdatedAt: now}
		if err := tx.Create(&tombstone).Error; err != nil {
			return tombstoned, err
		}
	}
	return tombstoned, nil
}
