package expenses

import (
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"
)

func parseStatementCSV(manifest StatementManifest, data []byte) StatementPreview {
	preview := StatementPreview{Manifest: manifest, Errors: []StatementValidationError{}}
	sum := sha256.Sum256(data)
	preview.SHA256 = hex.EncodeToString(sum[:])
	if err := validateStatementManifest(&manifest); err != nil {
		preview.Errors = append(preview.Errors, StatementValidationError{Row: 0, Field: "manifest", Message: err.Error()})
		preview.Manifest = manifest
		return preview
	}
	preview.Manifest = manifest

	reader := csv.NewReader(strings.NewReader(string(data)))
	reader.FieldsPerRecord = -1
	header, err := reader.Read()
	if errors.Is(err, io.EOF) {
		preview.Errors = append(preview.Errors, StatementValidationError{Row: 1, Field: "header", Message: "missing CSV header"})
		return preview
	}
	if err != nil {
		preview.Errors = append(preview.Errors, StatementValidationError{Row: 1, Field: "header", Message: err.Error()})
		return preview
	}
	columns, headerErrors := statementColumns(header)
	preview.Errors = append(preview.Errors, headerErrors...)
	if len(headerErrors) > 0 {
		return preview
	}

	rowNumber := 1
	seen := map[string]struct{}{}
	for {
		record, readErr := reader.Read()
		if errors.Is(readErr, io.EOF) {
			break
		}
		rowNumber++
		if readErr != nil {
			preview.Errors = append(preview.Errors, StatementValidationError{Row: rowNumber, Field: "csv", Message: readErr.Error()})
			continue
		}
		if len(record) == 1 && strings.TrimSpace(record[0]) == "" {
			continue
		}
		row, rowErrors := parseStatementRow(columns, record, manifest, rowNumber)
		preview.Errors = append(preview.Errors, rowErrors...)
		if len(rowErrors) > 0 {
			continue
		}
		if _, exists := seen[row.TransactionID]; exists {
			preview.Errors = append(preview.Errors, StatementValidationError{Row: rowNumber, Field: "transaction_id", Message: "duplicate transaction ID"})
			continue
		}
		seen[row.TransactionID] = struct{}{}
		preview.RowCount++
	}
	preview.Valid = len(preview.Errors) == 0
	return preview
}

func validateStatementManifest(manifest *StatementManifest) error {
	manifest.AccountKey = normalizeAccountKey(manifest.AccountKey)
	manifest.SourceKind = strings.ToLower(strings.TrimSpace(manifest.SourceKind))
	manifest.StatementRef = strings.TrimSpace(manifest.StatementRef)
	manifest.PeriodFrom = dateOnly(manifest.PeriodFrom)
	manifest.PeriodTo = dateOnly(manifest.PeriodTo)
	manifest.Completeness = strings.ToLower(strings.TrimSpace(manifest.Completeness))
	if manifest.AccountKey == "" || len(manifest.AccountKey) > maxAccountKeyLen || strings.ContainsAny(manifest.AccountKey, "/\\") {
		return fmt.Errorf("%w: account_key", ErrInvalidStatement)
	}
	if manifest.SourceKind == "" || len(manifest.SourceKind) > maxSourceKindLen {
		return fmt.Errorf("%w: source_kind", ErrInvalidStatement)
	}
	if manifest.StatementRef == "" || len(manifest.StatementRef) > maxSourceRefLen || strings.ContainsAny(manifest.StatementRef, "/\\") {
		return fmt.Errorf("%w: statement_ref", ErrInvalidStatement)
	}
	if !manifest.PeriodFrom.Before(manifest.PeriodTo) {
		return fmt.Errorf("%w: period", ErrInvalidStatement)
	}
	if manifest.Completeness != StatementCompletenessPartial && manifest.Completeness != StatementCompletenessComplete {
		return fmt.Errorf("%w: completeness", ErrInvalidStatement)
	}
	if manifest.Revision <= 0 {
		return fmt.Errorf("%w: revision", ErrInvalidStatement)
	}
	return nil
}

func statementColumns(header []string) (map[string]int, []StatementValidationError) {
	columns := make(map[string]int, len(header))
	errorsFound := []StatementValidationError{}
	known := map[string]bool{}
	for _, name := range append(requiredStatementColumns, "note", "original_transaction_ref") {
		known[name] = true
	}
	for index, value := range header {
		name := strings.TrimSpace(value)
		if name == "" || !known[name] {
			errorsFound = append(errorsFound, StatementValidationError{Row: 1, Field: "header", Message: "unknown or empty column " + strconv.Quote(name)})
			continue
		}
		if _, exists := columns[name]; exists {
			errorsFound = append(errorsFound, StatementValidationError{Row: 1, Field: "header", Message: "duplicate column " + name})
			continue
		}
		columns[name] = index
	}
	for _, required := range requiredStatementColumns {
		if _, exists := columns[required]; !exists {
			errorsFound = append(errorsFound, StatementValidationError{Row: 1, Field: "header", Message: "missing column " + required})
		}
	}
	return columns, errorsFound
}

func parseStatementRow(columns map[string]int, record []string, manifest StatementManifest, rowNumber int) (StatementRow, []StatementValidationError) {
	value := func(name string) string {
		index, exists := columns[name]
		if !exists || index >= len(record) {
			return ""
		}
		return strings.TrimSpace(record[index])
	}
	row := StatementRow{TransactionID: value("transaction_id"), Currency: strings.ToUpper(value("currency")), Kind: strings.ToLower(value("kind")), Category: strings.ToLower(value("category")), Merchant: value("merchant"), Note: value("note"), OriginalTransactionRef: value("original_transaction_ref")}
	errorsFound := []StatementValidationError{}
	if row.TransactionID == "" || len(row.TransactionID) > maxSourceRefLen || strings.ContainsAny(row.TransactionID, "/\\") {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "transaction_id", Message: "must be a non-empty stable identifier"})
	}
	parsedDate, err := time.Parse(statementDateFormat, value("occurred_on"))
	if err != nil {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "occurred_on", Message: "must use YYYY-MM-DD"})
	} else {
		row.OccurredOn = parsedDate
		if parsedDate.Before(manifest.PeriodFrom) || !parsedDate.Before(manifest.PeriodTo) {
			errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "occurred_on", Message: "must be inside the manifest period"})
		}
	}
	amount, err := strconv.ParseInt(value("amount_minor"), 10, 64)
	if err != nil || amount <= 0 {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "amount_minor", Message: "must be a positive integer"})
	} else {
		row.AmountMinor = amount
	}
	if _, exists := SupportedCurrencies[row.Currency]; !exists {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "currency", Message: "unsupported currency"})
	}
	if row.Kind == "transfer" {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "kind", Message: "transfers are not spending rows"})
	} else if row.Kind != KindExpense && row.Kind != KindRefund {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "kind", Message: "must be expense or refund"})
	}
	if _, exists := SupportedCategories[row.Category]; !exists {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "category", Message: "unsupported category"})
	}
	if utf8RuneCount(row.Merchant) > maxMerchantLen || utf8RuneCount(row.Note) > maxNoteLen {
		errorsFound = append(errorsFound, StatementValidationError{Row: rowNumber, Field: "merchant/note", Message: "text exceeds the supported length"})
	}
	return row, errorsFound
}

func utf8RuneCount(value string) int {
	return len([]rune(value))
}

func statementRowFingerprint(row StatementRow) string {
	payload, _ := json.Marshal(row)
	sum := sha256.Sum256(payload)
	return hex.EncodeToString(sum[:])
}

// ImportStatement applies one validated statement atomically. A partial
// statement never deletes rows; only a complete revision can create
