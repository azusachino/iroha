package expenses

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-runtime/revisions"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	StatementCompletenessPartial  = "partial"
	StatementCompletenessComplete = "complete"
	statementDateFormat           = "2006-01-02"
)

var (
	ErrInvalidStatement   = errors.New("invalid expense statement")
	ErrStatementConflict  = errors.New("expense statement revision conflict")
	ErrStatementOutOfDate = errors.New("expense statement revision is older than the latest revision")
)

type StatementManifest struct {
	AccountKey   string    `json:"account_key"`
	SourceKind   string    `json:"source_kind"`
	StatementRef string    `json:"statement_ref"`
	PeriodFrom   time.Time `json:"period_from"`
	PeriodTo     time.Time `json:"period_to"`
	Completeness string    `json:"completeness"`
	Revision     int64     `json:"revision"`
}

type StatementRow struct {
	TransactionID          string
	OccurredOn             time.Time
	Currency               string
	AmountMinor            int64
	Kind                   string
	Category               string
	Merchant               string
	Note                   string
	OriginalTransactionRef string
}

type StatementValidationError struct {
	Row     int    `json:"row"`
	Field   string `json:"field"`
	Message string `json:"message"`
}

type StatementPreview struct {
	Manifest StatementManifest          `json:"manifest"`
	SHA256   string                     `json:"sha256"`
	RowCount int                        `json:"row_count"`
	Valid    bool                       `json:"valid"`
	Errors   []StatementValidationError `json:"errors"`
}

type StatementImportResult struct {
	Statement  models.ExpenseStatement `json:"statement"`
	Created    bool                    `json:"created"`
	Idempotent bool                    `json:"idempotent"`
	Changed    int                     `json:"changed"`
	Tombstoned int                     `json:"tombstoned"`
}

var requiredStatementColumns = []string{"transaction_id", "occurred_on", "currency", "amount_minor", "kind", "category", "merchant"}

// PreviewStatement validates the complete CSV without writing anything.
func (s *Service) PreviewStatement(manifest StatementManifest, data []byte) StatementPreview {
	return parseStatementCSV(manifest, data)
}

// tombstones, and only inside its declared account/source/period scope.
func (s *Service) ImportStatement(manifest StatementManifest, data []byte) (StatementImportResult, error) {
	preview := parseStatementCSV(manifest, data)
	if !preview.Valid {
		return StatementImportResult{}, fmt.Errorf("%w: %d validation error(s)", ErrInvalidStatement, len(preview.Errors))
	}
	manifest = preview.Manifest
	var result StatementImportResult
	err := s.db.Transaction(func(tx *gorm.DB) error {
		var latest models.ExpenseStatement
		latestErr := tx.Where("account_key = ? and source_kind = ? and statement_ref = ?", manifest.AccountKey, manifest.SourceKind, manifest.StatementRef).Order("revision desc").First(&latest).Error
		if latestErr == nil {
			switch {
			case manifest.Revision < latest.Revision:
				return ErrStatementOutOfDate
			case manifest.Revision == latest.Revision && latest.SHA256 == preview.SHA256:
				result = StatementImportResult{Statement: latest, Idempotent: true}
				return nil
			case manifest.Revision == latest.Revision:
				return ErrStatementConflict
			}
		} else if !errors.Is(latestErr, gorm.ErrRecordNotFound) {
			return latestErr
		}

		now := time.Now().UTC()
		statement := models.ExpenseStatement{ID: uuid.New(), AccountKey: manifest.AccountKey, SourceKind: manifest.SourceKind, StatementRef: manifest.StatementRef, PeriodFrom: manifest.PeriodFrom, PeriodTo: manifest.PeriodTo, Completeness: manifest.Completeness, Revision: manifest.Revision, SHA256: preview.SHA256, RowCount: preview.RowCount, CreatedAt: now, UpdatedAt: now}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&statement).Error; err != nil {
			return err
		}
		changed := 0
		incoming := make(map[string]struct{}, len(preview.Errors))
		idsByTransaction := make(map[string]uuid.UUID, len(preview.Errors))
		rows := parseValidStatementRows(manifest, data)
		for _, row := range rows {
			incoming[row.TransactionID] = struct{}{}
			expenseID, didChange, err := s.applyStatementRow(tx, statement.ID, manifest, row, now)
			if err != nil {
				return err
			}
			if didChange {
				changed++
			}
			idsByTransaction[row.TransactionID] = expenseID
		}
		for _, row := range rows {
			if row.Kind != KindRefund || row.OriginalTransactionRef == "" {
				continue
			}
			targetID := idsByTransaction[row.OriginalTransactionRef]
			if targetID == uuid.Nil {
				var target models.Expense
				if err := tx.Where("account_key = ? and source_kind = ? and source_ref = ?", manifest.AccountKey, manifest.SourceKind, row.OriginalTransactionRef).First(&target).Error; err == nil {
					targetID = target.ID
				} else if !errors.Is(err, gorm.ErrRecordNotFound) {
					return err
				}
			}
			if targetID != uuid.Nil {
				resultChanged, err := s.linkStatementRefund(tx, manifest, row, targetID, now)
				if err != nil {
					return err
				}
				if resultChanged {
					changed++
				}
			}
		}

		tombstoned, err := s.tombstoneMissingStatementRows(tx, statement.ID, manifest, incoming, now)
		if err != nil {
			return err
		}
		result = StatementImportResult{Statement: statement, Created: true, Changed: changed, Tombstoned: tombstoned}
		namespaces := []string{revisions.NamespaceCoverage}
		if changed > 0 || tombstoned > 0 {
			namespaces = append(namespaces, revisions.NamespaceExpenses, revisions.NamespaceMetrics, revisions.NamespaceReports)
		}
		return revisions.Bump(tx, namespaces...)
	})
	return result, err
}

func parseValidStatementRows(manifest StatementManifest, data []byte) []StatementRow {
	preview := parseStatementCSV(manifest, data)
	if !preview.Valid {
		return nil
	}
	reader := csv.NewReader(strings.NewReader(string(data)))
	reader.FieldsPerRecord = -1
	header, _ := reader.Read()
	columns, _ := statementColumns(header)
	rows := []StatementRow{}
	for {
		record, err := reader.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil || len(record) == 1 && strings.TrimSpace(record[0]) == "" {
			continue
		}
		row, rowErrors := parseStatementRow(columns, record, manifest, 0)
		if len(rowErrors) == 0 {
			rows = append(rows, row)
		}
	}
	return rows
}
