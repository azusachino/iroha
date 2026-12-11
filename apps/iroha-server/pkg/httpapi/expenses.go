package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"github.com/azusachino/iroha/apps/iroha-runtime/cache"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/expenses"
)

func (s *Server) handleCreateExpense(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	var request createExpenseRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	input, err := request.createInput()
	if err != nil {
		writeExpenseError(w, err)
		return
	}
	result, err := s.deps.ExpenseService.Create(input)
	if err != nil {
		writeExpenseError(w, err)
		return
	}
	status := http.StatusOK
	if result.Created {
		status = http.StatusCreated
		if err := s.invalidateExpenseCaches(r); err != nil {
			s.deps.Logger.Error("invalidate caches after expense creation", "error", err)
		}
	}
	writeJSON(w, status, toExpenseResponse(result.Expense))
}

func (s *Server) handlePreviewExpenseStatement(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	var request statementRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	manifest, err := request.Manifest.input()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	preview := s.deps.ExpenseService.PreviewStatement(manifest, []byte(request.CSV))
	writeJSON(w, http.StatusOK, statementPreviewResponse{Manifest: statementManifestResponse(preview.Manifest), SHA256: preview.SHA256, RowCount: preview.RowCount, Valid: preview.Valid, Errors: preview.Errors})
}

func (s *Server) handleImportExpenseStatement(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	var request statementRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	manifest, err := request.Manifest.input()
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	result, err := s.deps.ExpenseService.ImportStatement(manifest, []byte(request.CSV))
	if err != nil {
		switch {
		case errors.Is(err, expenses.ErrStatementConflict), errors.Is(err, expenses.ErrStatementOutOfDate), errors.Is(err, expenses.ErrSourceConflict):
			writeError(w, http.StatusConflict, err.Error())
		case errors.Is(err, expenses.ErrInvalidStatement):
			writeError(w, http.StatusBadRequest, err.Error())
		default:
			s.deps.Logger.Error("import expense statement", "error", err)
			writeError(w, http.StatusInternalServerError, "failed to import expense statement")
		}
		return
	}
	if result.Created && (result.Changed > 0 || result.Tombstoned > 0) {
		if err := s.invalidateExpenseCaches(r); err != nil {
			s.deps.Logger.Error("invalidate caches after expense statement import", "error", err)
		}
	}
	status := http.StatusCreated
	if result.Idempotent {
		status = http.StatusOK
	}
	writeJSON(w, status, statementImportResponse{Statement: toStatementResponse(result.Statement), Created: result.Created, Idempotent: result.Idempotent, Changed: result.Changed, Tombstoned: result.Tombstoned})
}

func (s *Server) handleListExpenses(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	filters, ok := s.parseExpenseFilters(w, r)
	if !ok {
		return
	}
	page, err := s.deps.ExpenseService.List(filters)
	if err != nil {
		s.deps.Logger.Error("list expenses", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to list expenses")
		return
	}
	response := expensePageResponse{Items: make([]expenseResponse, 0, len(page.Items)), HasMore: page.HasMore}
	for _, row := range page.Items {
		response.Items = append(response.Items, toExpenseResponse(row))
	}
	if page.NextCursor != nil {
		cursor := expenses.EncodeCursor(*page.NextCursor)
		response.NextCursor = &cursor
	}
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleGetExpense(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	id, ok := parseExpenseID(w, r)
	if !ok {
		return
	}
	row, err := s.deps.ExpenseService.Get(id)
	if err != nil {
		writeExpenseError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, toExpenseResponse(row))
}

func (s *Server) handleReplaceExpense(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	id, ok := parseExpenseID(w, r)
	if !ok {
		return
	}
	var request replaceExpenseRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	input, err := request.replaceInput()
	if err != nil {
		writeExpenseError(w, err)
		return
	}
	row, err := s.deps.ExpenseService.Replace(id, input)
	if err != nil {
		writeExpenseError(w, err)
		return
	}
	if err := s.invalidateExpenseCaches(r); err != nil {
		s.deps.Logger.Error("invalidate caches after expense replacement", "error", err)
	}
	writeJSON(w, http.StatusOK, toExpenseResponse(row))
}

func (s *Server) handleDeleteExpense(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	id, ok := parseExpenseID(w, r)
	if !ok {
		return
	}
	if err := s.deps.ExpenseService.Delete(id); err != nil {
		writeExpenseError(w, err)
		return
	}
	if err := s.invalidateExpenseCaches(r); err != nil {
		s.deps.Logger.Error("invalidate caches after expense deletion", "error", err)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleExpenseBounds(w http.ResponseWriter, r *http.Request) {
	if s.deps.ExpenseService == nil {
		writeError(w, http.StatusServiceUnavailable, "expense service unavailable")
		return
	}
	timezone := r.URL.Query().Get("timezone")
	if timezone == "" {
		timezone = s.deps.Config.Server.Timezone
	}
	minDate, maxDate, ok, err := s.deps.ExpenseService.Bounds(s.clockNow(), timezone)
	if err != nil {
		if strings.Contains(err.Error(), "load timezone") {
			writeError(w, http.StatusBadRequest, "invalid timezone")
			return
		}
		s.deps.Logger.Error("expense bounds", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to load expense bounds")
		return
	}
	writeBounds(w, minDate, maxDate, ok)
}

func (s *Server) invalidateExpenseCaches(r *http.Request) error {
	if s.deps.Cache == nil {
		return nil
	}
	return s.deps.Cache.InvalidateChange(r.Context(), cache.ChangeExpense)
}
