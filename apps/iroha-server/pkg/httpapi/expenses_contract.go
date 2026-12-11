package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/expenses"
)

type expenseItemRequest struct {
	Name        string `json:"name"`
	AmountMinor *int64 `json:"amount_minor"`
}

type expenseSourceRequest struct {
	Kind string `json:"kind"`
	Ref  string `json:"ref"`
}

type createExpenseRequest struct {
	OccurredOn             string               `json:"occurred_on"`
	AccountKey             string               `json:"account_key"`
	Kind                   string               `json:"kind"`
	RefundOf               string               `json:"refund_of,omitempty"`
	OriginalTransactionRef string               `json:"original_transaction_ref,omitempty"`
	Currency               string               `json:"currency"`
	AmountMinor            int64                `json:"amount_minor"`
	Category               string               `json:"category"`
	Merchant               string               `json:"merchant"`
	Note                   string               `json:"note"`
	Items                  []expenseItemRequest `json:"items"`
	Source                 expenseSourceRequest `json:"source"`
}

type replaceExpenseRequest struct {
	OccurredOn             string               `json:"occurred_on"`
	AccountKey             string               `json:"account_key"`
	Kind                   string               `json:"kind"`
	RefundOf               string               `json:"refund_of,omitempty"`
	OriginalTransactionRef string               `json:"original_transaction_ref,omitempty"`
	Currency               string               `json:"currency"`
	AmountMinor            int64                `json:"amount_minor"`
	Category               string               `json:"category"`
	Merchant               string               `json:"merchant"`
	Note                   string               `json:"note"`
	Items                  []expenseItemRequest `json:"items"`
}

type expenseItemResponse struct {
	Name        string `json:"name"`
	AmountMinor *int64 `json:"amount_minor,omitempty"`
}

type expenseSourceResponse struct {
	Kind string `json:"kind"`
	Ref  string `json:"ref"`
}

type expenseResponse struct {
	ID                     string                `json:"id"`
	OccurredOn             string                `json:"occurred_on"`
	AccountKey             string                `json:"account_key"`
	Kind                   string                `json:"kind"`
	RefundOf               string                `json:"refund_of,omitempty"`
	OriginalTransactionRef string                `json:"original_transaction_ref,omitempty"`
	Currency               string                `json:"currency"`
	CurrencyExponent       int                   `json:"currency_exponent"`
	AmountMinor            int64                 `json:"amount_minor"`
	Category               string                `json:"category"`
	Merchant               string                `json:"merchant"`
	Note                   string                `json:"note"`
	Items                  []expenseItemResponse `json:"items"`
	Source                 expenseSourceResponse `json:"source"`
	CreatedAt              time.Time             `json:"created_at"`
	UpdatedAt              time.Time             `json:"updated_at"`
}

type statementManifestRequest struct {
	AccountKey   string `json:"account_key"`
	SourceKind   string `json:"source_kind"`
	StatementRef string `json:"statement_ref"`
	PeriodFrom   string `json:"period_from"`
	PeriodTo     string `json:"period_to"`
	Completeness string `json:"completeness"`
	Revision     int64  `json:"revision"`
}

type statementRequest struct {
	Manifest statementManifestRequest `json:"manifest"`
	CSV      string                   `json:"csv"`
}

type statementPreviewResponse struct {
	Manifest statementManifestRequest            `json:"manifest"`
	SHA256   string                              `json:"sha256"`
	RowCount int                                 `json:"row_count"`
	Valid    bool                                `json:"valid"`
	Errors   []expenses.StatementValidationError `json:"errors"`
}

type statementResponse struct {
	ID           string    `json:"id"`
	AccountKey   string    `json:"account_key"`
	SourceKind   string    `json:"source_kind"`
	StatementRef string    `json:"statement_ref"`
	PeriodFrom   string    `json:"period_from"`
	PeriodTo     string    `json:"period_to"`
	Completeness string    `json:"completeness"`
	Revision     int64     `json:"revision"`
	SHA256       string    `json:"sha256"`
	RowCount     int       `json:"row_count"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type statementImportResponse struct {
	Statement  statementResponse `json:"statement"`
	Created    bool              `json:"created"`
	Idempotent bool              `json:"idempotent"`
	Changed    int               `json:"changed"`
	Tombstoned int               `json:"tombstoned"`
}

type expensePageResponse struct {
	Items      []expenseResponse `json:"items"`
	NextCursor *string           `json:"next_cursor"`
	HasMore    bool              `json:"has_more"`
}

func statementManifestResponse(manifest expenses.StatementManifest) statementManifestRequest {
	return statementManifestRequest{AccountKey: manifest.AccountKey, SourceKind: manifest.SourceKind, StatementRef: manifest.StatementRef, PeriodFrom: manifest.PeriodFrom.Format("2006-01-02"), PeriodTo: manifest.PeriodTo.Format("2006-01-02"), Completeness: manifest.Completeness, Revision: manifest.Revision}
}

func toStatementResponse(statement models.ExpenseStatement) statementResponse {
	return statementResponse{ID: statement.ID.String(), AccountKey: statement.AccountKey, SourceKind: statement.SourceKind, StatementRef: statement.StatementRef, PeriodFrom: statement.PeriodFrom.Format("2006-01-02"), PeriodTo: statement.PeriodTo.Format("2006-01-02"), Completeness: statement.Completeness, Revision: statement.Revision, SHA256: statement.SHA256, RowCount: statement.RowCount, CreatedAt: statement.CreatedAt, UpdatedAt: statement.UpdatedAt}
}

func writeExpenseError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, expenses.ErrInvalidExpense):
		writeError(w, http.StatusBadRequest, "invalid expense")
	case errors.Is(err, expenses.ErrSourceConflict):
		writeContractError(w, http.StatusConflict, "expense_source_conflict", err.Error())
	case errors.Is(err, expenses.ErrDeleted):
		writeContractError(w, http.StatusGone, "expense_deleted", err.Error())
	case errors.Is(err, expenses.ErrNotFound):
		writeError(w, http.StatusNotFound, "expense not found")
	default:
		writeError(w, http.StatusInternalServerError, "failed to access expense")
	}
}

func toExpenseResponse(row models.Expense) expenseResponse {
	items := make([]expenses.Item, 0)
	if len(row.ItemsJSON) > 0 {
		_ = json.Unmarshal(row.ItemsJSON, &items)
	}
	responseItems := make([]expenseItemResponse, 0, len(items))
	for _, item := range items {
		responseItems = append(responseItems, expenseItemResponse{Name: item.Name, AmountMinor: item.AmountMinor})
	}
	refundOf := ""
	if row.RefundOfExpenseID != nil {
		refundOf = ids.Encode(ids.ExpensePrefix, *row.RefundOfExpenseID)
	}
	return expenseResponse{
		ID:         ids.Encode(ids.ExpensePrefix, row.ID),
		OccurredOn: row.OccurredOn.Format("2006-01-02"),
		AccountKey: row.AccountKey, Kind: row.Kind, RefundOf: refundOf, OriginalTransactionRef: row.OriginalTransactionRef,
		Currency:         row.Currency,
		CurrencyExponent: expenses.SupportedCurrencies[row.Currency],
		AmountMinor:      row.AmountMinor,
		Category:         row.Category,
		Merchant:         row.Merchant,
		Note:             row.Note,
		Items:            responseItems,
		Source:           expenseSourceResponse{Kind: row.SourceKind, Ref: row.SourceRef},
		CreatedAt:        row.CreatedAt,
		UpdatedAt:        row.UpdatedAt,
	}
}
