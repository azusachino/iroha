package httpapi

import (
	"errors"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/expenses"
)

func (r createExpenseRequest) createInput() (expenses.CreateInput, error) {
	occurredOn, err := time.Parse("2006-01-02", strings.TrimSpace(r.OccurredOn))
	if err != nil {
		return expenses.CreateInput{}, errors.Join(expenses.ErrInvalidExpense, errors.New("occurred_on"))
	}
	refundOf, err := parseOptionalExpenseID(r.RefundOf)
	if err != nil {
		return expenses.CreateInput{}, err
	}
	return expenses.CreateInput{
		OccurredOn: occurredOn, AccountKey: r.AccountKey, Kind: r.Kind, RefundOfExpenseID: refundOf, OriginalTransactionRef: r.OriginalTransactionRef,
		Currency:    r.Currency,
		AmountMinor: r.AmountMinor,
		Category:    r.Category,
		Merchant:    r.Merchant,
		Note:        r.Note,
		Items:       toExpenseItems(r.Items),
		Source:      expenses.Source{Kind: r.Source.Kind, Ref: r.Source.Ref},
	}, nil
}

func (r replaceExpenseRequest) replaceInput() (expenses.ReplaceInput, error) {
	occurredOn, err := time.Parse("2006-01-02", strings.TrimSpace(r.OccurredOn))
	if err != nil {
		return expenses.ReplaceInput{}, errors.Join(expenses.ErrInvalidExpense, errors.New("occurred_on"))
	}
	refundOf, err := parseOptionalExpenseID(r.RefundOf)
	if err != nil {
		return expenses.ReplaceInput{}, err
	}
	return expenses.ReplaceInput{
		OccurredOn: occurredOn, AccountKey: r.AccountKey, Kind: r.Kind, RefundOfExpenseID: refundOf, OriginalTransactionRef: r.OriginalTransactionRef,
		Currency:    r.Currency,
		AmountMinor: r.AmountMinor,
		Category:    r.Category,
		Merchant:    r.Merchant,
		Note:        r.Note,
		Items:       toExpenseItems(r.Items),
	}, nil
}

func toExpenseItems(items []expenseItemRequest) []expenses.Item {
	result := make([]expenses.Item, 0, len(items))
	for _, item := range items {
		result = append(result, expenses.Item{Name: item.Name, AmountMinor: item.AmountMinor})
	}
	return result
}

func (r statementManifestRequest) input() (expenses.StatementManifest, error) {
	from, err := time.Parse("2006-01-02", strings.TrimSpace(r.PeriodFrom))
	if err != nil {
		return expenses.StatementManifest{}, errors.New("invalid period_from")
	}
	to, err := time.Parse("2006-01-02", strings.TrimSpace(r.PeriodTo))
	if err != nil {
		return expenses.StatementManifest{}, errors.New("invalid period_to")
	}
	return expenses.StatementManifest{AccountKey: r.AccountKey, SourceKind: r.SourceKind, StatementRef: r.StatementRef, PeriodFrom: from, PeriodTo: to, Completeness: r.Completeness, Revision: r.Revision}, nil
}
