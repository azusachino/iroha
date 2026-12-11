package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/expenses"
	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

func parseExpenseFilters(w http.ResponseWriter, r *http.Request) (expenses.ListFilters, bool) {
	limit, ok := parsePageLimit(w, r)
	if !ok {
		return expenses.ListFilters{}, false
	}
	query := r.URL.Query()
	filters := expenses.ListFilters{Limit: limit}
	for key, destination := range map[string]**time.Time{"from": &filters.From, "to": &filters.To} {
		if value := query.Get(key); value != "" {
			parsed, err := time.Parse("2006-01-02", value)
			if err != nil {
				writeError(w, http.StatusBadRequest, "invalid "+key)
				return expenses.ListFilters{}, false
			}
			*destination = &parsed
		}
	}
	if filters.From != nil && filters.To != nil && filters.From.After(*filters.To) {
		writeError(w, http.StatusBadRequest, "invalid date range")
		return expenses.ListFilters{}, false
	}
	if value := query.Get("currency"); value != "" {
		filters.Currency = strings.ToUpper(strings.TrimSpace(value))
		if _, ok := expenses.SupportedCurrencies[filters.Currency]; !ok {
			writeError(w, http.StatusBadRequest, "invalid currency")
			return expenses.ListFilters{}, false
		}
	}
	if value := query.Get("account_key"); value != "" {
		filters.AccountKey = strings.TrimSpace(value)
	}
	if value := query.Get("kind"); value != "" {
		filters.Kind = strings.ToLower(strings.TrimSpace(value))
		if filters.Kind != expenses.KindExpense && filters.Kind != expenses.KindRefund {
			writeError(w, http.StatusBadRequest, "invalid kind")
			return expenses.ListFilters{}, false
		}
	}
	if value := query.Get("category"); value != "" {
		filters.Category = strings.ToLower(strings.TrimSpace(value))
		if _, ok := expenses.SupportedCategories[filters.Category]; !ok {
			writeError(w, http.StatusBadRequest, "invalid category")
			return expenses.ListFilters{}, false
		}
	}
	if value := query.Get("cursor"); value != "" {
		cursor, err := expenses.DecodeCursor(value)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid cursor")
			return expenses.ListFilters{}, false
		}
		filters.Cursor = &cursor
	}
	return filters, true
}

func parseExpenseID(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool) {
	id, err := ids.Decode(ids.ExpensePrefix, chi.URLParam(r, "expenseId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid expense id")
		return uuid.Nil, false
	}
	return id, true
}

func parseOptionalExpenseID(value string) (*uuid.UUID, error) {
	if strings.TrimSpace(value) == "" {
		return nil, nil
	}
	id, err := ids.Decode(ids.ExpensePrefix, strings.TrimSpace(value))
	if err != nil {
		return nil, errors.Join(expenses.ErrInvalidExpense, errors.New("refund_of"))
	}
	return &id, nil
}
