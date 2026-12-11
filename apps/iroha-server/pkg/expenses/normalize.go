package expenses

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

func NormalizeCreate(input CreateInput) (CreateInput, string, error) {
	normalized := CreateInput{
		OccurredOn: dateOnly(input.OccurredOn), AccountKey: normalizeAccountKey(input.AccountKey), Kind: normalizeKind(input.Kind),
		RefundOfExpenseID:      input.RefundOfExpenseID,
		OriginalTransactionRef: strings.TrimSpace(input.OriginalTransactionRef),
		Currency:               strings.ToUpper(strings.TrimSpace(input.Currency)),
		AmountMinor:            input.AmountMinor,
		Category:               strings.ToLower(strings.TrimSpace(input.Category)),
		Merchant:               strings.TrimSpace(input.Merchant),
		Note:                   strings.TrimSpace(input.Note),
		Source: Source{
			Kind: strings.ToLower(strings.TrimSpace(input.Source.Kind)),
			Ref:  strings.TrimSpace(input.Source.Ref),
		},
	}
	normalized.Items = normalizeItems(input.Items)
	if err := validateCreate(normalized); err != nil {
		return CreateInput{}, "", err
	}
	fingerprint, err := fingerprintCreate(normalized)
	if err != nil {
		return CreateInput{}, "", err
	}
	return normalized, fingerprint, nil
}

// NormalizeReplace validates and canonicalizes mutable fields.
func NormalizeReplace(input ReplaceInput) (ReplaceInput, error) {
	normalized := ReplaceInput{
		OccurredOn: dateOnly(input.OccurredOn), AccountKey: normalizeAccountKey(input.AccountKey), Kind: normalizeKind(input.Kind),
		RefundOfExpenseID:      input.RefundOfExpenseID,
		OriginalTransactionRef: strings.TrimSpace(input.OriginalTransactionRef),
		Currency:               strings.ToUpper(strings.TrimSpace(input.Currency)),
		AmountMinor:            input.AmountMinor,
		Category:               strings.ToLower(strings.TrimSpace(input.Category)),
		Merchant:               strings.TrimSpace(input.Merchant),
		Note:                   strings.TrimSpace(input.Note),
		Items:                  normalizeItems(input.Items),
	}
	if err := validateMutable(normalized.OccurredOn, normalized.Currency, normalized.AmountMinor, normalized.Category, normalized.Merchant, normalized.Note, normalized.Items); err != nil {
		return ReplaceInput{}, err
	}
	if err := validateAccountAndKind(normalized.AccountKey, normalized.Kind); err != nil {
		return ReplaceInput{}, err
	}
	return normalized, nil
}

func normalizeItems(items []Item) []Item {
	normalized := make([]Item, 0, len(items))
	for _, item := range items {
		normalized = append(normalized, Item{Name: strings.TrimSpace(item.Name), AmountMinor: item.AmountMinor})
	}
	return normalized
}

func validateCreate(input CreateInput) error {
	if err := validateMutable(input.OccurredOn, input.Currency, input.AmountMinor, input.Category, input.Merchant, input.Note, input.Items); err != nil {
		return err
	}
	if input.Source.Kind == "" || len(input.Source.Kind) > maxSourceKindLen {
		return fmt.Errorf("%w: source.kind", ErrInvalidExpense)
	}
	if err := validateAccountAndKind(input.AccountKey, input.Kind); err != nil {
		return err
	}
	if input.Source.Ref == "" || len(input.Source.Ref) > maxSourceRefLen || strings.ContainsAny(input.Source.Ref, `/\\`) {
		return fmt.Errorf("%w: source.ref", ErrInvalidExpense)
	}
	return nil
}

func validateMutable(occurredOn time.Time, currency string, amountMinor int64, category, merchant, note string, items []Item) error {
	if occurredOn.IsZero() {
		return fmt.Errorf("%w: occurred_on", ErrInvalidExpense)
	}
	if _, ok := SupportedCurrencies[currency]; !ok {
		return fmt.Errorf("%w: currency", ErrInvalidExpense)
	}
	if amountMinor <= 0 {
		return fmt.Errorf("%w: amount_minor", ErrInvalidExpense)
	}
	if _, ok := SupportedCategories[category]; !ok {
		return fmt.Errorf("%w: category", ErrInvalidExpense)
	}
	if utf8.RuneCountInString(merchant) > maxMerchantLen {
		return fmt.Errorf("%w: merchant", ErrInvalidExpense)
	}
	if utf8.RuneCountInString(note) > maxNoteLen {
		return fmt.Errorf("%w: note", ErrInvalidExpense)
	}
	if len(items) > MaxItems {
		return fmt.Errorf("%w: items", ErrInvalidExpense)
	}
	for _, item := range items {
		if item.Name == "" || utf8.RuneCountInString(item.Name) > maxItemNameLen {
			return fmt.Errorf("%w: item.name", ErrInvalidExpense)
		}
		if item.AmountMinor != nil && *item.AmountMinor < 0 {
			return fmt.Errorf("%w: item.amount_minor", ErrInvalidExpense)
		}
	}
	return nil
}

func validateAccountAndKind(accountKey, kind string) error {
	if accountKey == "" || utf8.RuneCountInString(accountKey) > maxAccountKeyLen || strings.ContainsAny(accountKey, "/\\") {
		return fmt.Errorf("%w: account_key", ErrInvalidExpense)
	}
	if kind != KindExpense && kind != KindRefund {
		return fmt.Errorf("%w: kind", ErrInvalidExpense)
	}
	return nil
}

func normalizeAccountKey(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return "default"
	}
	return value
}

func normalizeKind(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" {
		return KindExpense
	}
	return value
}

type fingerprintPayload struct {
	OccurredOn             string     `json:"occurred_on"`
	AccountKey             string     `json:"account_key"`
	Kind                   string     `json:"kind"`
	RefundOfExpenseID      *uuid.UUID `json:"refund_of_expense_id,omitempty"`
	OriginalTransactionRef string     `json:"original_transaction_ref,omitempty"`
	Currency               string     `json:"currency"`
	AmountMinor            int64      `json:"amount_minor"`
	Category               string     `json:"category"`
	Merchant               string     `json:"merchant"`
	Note                   string     `json:"note"`
	Items                  []Item     `json:"items"`
	Source                 Source     `json:"source"`
}

func fingerprintCreate(input CreateInput) (string, error) {
	payload, err := json.Marshal(fingerprintPayload{
		OccurredOn: input.OccurredOn.Format("2006-01-02"), AccountKey: input.AccountKey, Kind: input.Kind, RefundOfExpenseID: input.RefundOfExpenseID, OriginalTransactionRef: input.OriginalTransactionRef, Currency: input.Currency,
		AmountMinor: input.AmountMinor, Category: input.Category, Merchant: input.Merchant,
		Note: input.Note, Items: input.Items, Source: input.Source,
	})
	if err != nil {
		return "", fmt.Errorf("fingerprint expense: %w", err)
	}
	sum := sha256.Sum256(payload)
	return hex.EncodeToString(sum[:]), nil
}

func dateOnly(value time.Time) time.Time {
	if value.IsZero() {
		return time.Time{}
	}
	year, month, day := value.Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
