package expenses

import (
	"errors"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/models"
)

type PeriodFilters struct {
	From time.Time
	To   time.Time
}

type PeriodCurrencyTotal struct {
	Currency          string
	CurrencyExponent  int
	GrossAmountMinor  int64
	RefundAmountMinor int64
	NetAmountMinor    int64
	PurchaseCount     int
	RefundCount       int
}

type PeriodCategoryTotal struct {
	Category          string
	Currency          string
	CurrencyExponent  int
	GrossAmountMinor  int64
	RefundAmountMinor int64
	NetAmountMinor    int64
	PurchaseCount     int
	RefundCount       int
}

type PeriodReport struct {
	ExpenseCount     int
	PurchaseCount    int
	RefundCount      int
	TotalsByCurrency []PeriodCurrencyTotal
	ByCategory       []PeriodCategoryTotal
}

type MetricValue struct {
	OccurredOn     time.Time
	AccountKey     string
	Kind           string
	Currency       string
	Category       string
	AmountMinor    int64
	MagnitudeMinor int64
	Source         string
}

func (s *Service) PeriodExpenses(filters PeriodFilters) ([]MetricValue, error) {
	if !filters.From.Before(filters.To) {
		return nil, errors.New("period from must be before to")
	}
	var rows []models.Expense
	if err := s.db.Where("deleted_at is null and occurred_on >= ? and occurred_on < ?", dateOnly(filters.From), dateOnly(filters.To)).
		Order("occurred_on asc, id asc").Find(&rows).Error; err != nil {
		return nil, err
	}
	values := make([]MetricValue, len(rows))
	for index, row := range rows {
		values[index] = MetricValue{
			OccurredOn: row.OccurredOn, AccountKey: row.AccountKey, Kind: row.Kind,
			Currency: row.Currency,
			Category: row.Category, AmountMinor: signedAmount(row), Source: row.SourceKind,
			MagnitudeMinor: row.AmountMinor,
		}
	}
	return values, nil
}

func (s *Service) PeriodReport(filters PeriodFilters) (PeriodReport, error) {
	if !filters.From.Before(filters.To) {
		return PeriodReport{}, errors.New("period from must be before to")
	}

	var expenseCountValue int64
	if err := s.db.Model(&models.Expense{}).
		Where("deleted_at is null and occurred_on >= ? and occurred_on < ?", dateOnly(filters.From), dateOnly(filters.To)).
		Count(&expenseCountValue).Error; err != nil {
		return PeriodReport{}, err
	}

	type currencyRow struct {
		Currency          string `gorm:"column:currency"`
		GrossAmountMinor  int64  `gorm:"column:gross_amount_minor"`
		RefundAmountMinor int64  `gorm:"column:refund_amount_minor"`
		NetAmountMinor    int64  `gorm:"column:net_amount_minor"`
		PurchaseCount     int    `gorm:"column:purchase_count"`
		RefundCount       int    `gorm:"column:refund_count"`
	}
	var currencyRows []currencyRow
	if err := s.db.Model(&models.Expense{}).
		Select("currency, coalesce(sum(amount_minor) filter (where kind = 'expense'), 0)::bigint AS gross_amount_minor, coalesce(sum(amount_minor) filter (where kind = 'refund'), 0)::bigint AS refund_amount_minor, coalesce(sum(case when kind = 'refund' then -amount_minor else amount_minor end), 0)::bigint AS net_amount_minor, count(*) filter (where kind = 'expense')::int AS purchase_count, count(*) filter (where kind = 'refund')::int AS refund_count").
		Where("deleted_at is null and occurred_on >= ? and occurred_on < ?", dateOnly(filters.From), dateOnly(filters.To)).
		Group("currency").Order("currency").Scan(&currencyRows).Error; err != nil {
		return PeriodReport{}, err
	}

	type categoryRow struct {
		Category          string `gorm:"column:category"`
		Currency          string `gorm:"column:currency"`
		GrossAmountMinor  int64  `gorm:"column:gross_amount_minor"`
		RefundAmountMinor int64  `gorm:"column:refund_amount_minor"`
		NetAmountMinor    int64  `gorm:"column:net_amount_minor"`
		PurchaseCount     int    `gorm:"column:purchase_count"`
		RefundCount       int    `gorm:"column:refund_count"`
	}
	var categoryRows []categoryRow
	if err := s.db.Model(&models.Expense{}).
		Select("category, currency, coalesce(sum(amount_minor) filter (where kind = 'expense'), 0)::bigint AS gross_amount_minor, coalesce(sum(amount_minor) filter (where kind = 'refund'), 0)::bigint AS refund_amount_minor, coalesce(sum(case when kind = 'refund' then -amount_minor else amount_minor end), 0)::bigint AS net_amount_minor, count(*) filter (where kind = 'expense')::int AS purchase_count, count(*) filter (where kind = 'refund')::int AS refund_count").
		Where("deleted_at is null and occurred_on >= ? and occurred_on < ?", dateOnly(filters.From), dateOnly(filters.To)).
		Group("category, currency").Order("category, currency").Scan(&categoryRows).Error; err != nil {
		return PeriodReport{}, err
	}

	totalsByCurrency := make([]PeriodCurrencyTotal, 0, len(currencyRows))
	for _, row := range currencyRows {
		totalsByCurrency = append(totalsByCurrency, PeriodCurrencyTotal{
			Currency: row.Currency, CurrencyExponent: SupportedCurrencies[row.Currency],
			GrossAmountMinor: row.GrossAmountMinor, RefundAmountMinor: row.RefundAmountMinor, NetAmountMinor: row.NetAmountMinor,
			PurchaseCount: row.PurchaseCount, RefundCount: row.RefundCount,
		})
	}
	byCategory := make([]PeriodCategoryTotal, 0, len(categoryRows))
	for _, row := range categoryRows {
		byCategory = append(byCategory, PeriodCategoryTotal{
			Category: row.Category, Currency: row.Currency, CurrencyExponent: SupportedCurrencies[row.Currency],
			GrossAmountMinor: row.GrossAmountMinor, RefundAmountMinor: row.RefundAmountMinor, NetAmountMinor: row.NetAmountMinor,
			PurchaseCount: row.PurchaseCount, RefundCount: row.RefundCount,
		})
	}
	purchaseCount, refundCount := 0, 0
	for _, row := range currencyRows {
		purchaseCount += row.PurchaseCount
		refundCount += row.RefundCount
	}
	return PeriodReport{ExpenseCount: int(expenseCountValue), PurchaseCount: purchaseCount, RefundCount: refundCount, TotalsByCurrency: totalsByCurrency, ByCategory: byCategory}, nil
}

func signedAmount(row models.Expense) int64 {
	if row.Kind == KindRefund {
		return -row.AmountMinor
	}
	return row.AmountMinor
}

// Bounds returns the earliest and latest occurred-on dates among active
// (non-deleted) expenses. maxDate is capped at now (in the requested
// timezone) so a bad entry with a future date can never widen the
// navigable range; the past is never capped. ok is false when no active
// expenses exist.
func (s *Service) Bounds(now time.Time, timezone string) (minDate, maxDate string, ok bool, err error) {
	location, err := time.LoadLocation(timezone)
	if err != nil {
		return "", "", false, fmt.Errorf("load timezone: %w", err)
	}
	var row struct {
		Min *string
		Max *string
	}
	if err := s.db.Model(&models.Expense{}).
		Where("deleted_at is null").
		Select("to_char(min(occurred_on), 'YYYY-MM-DD') as min, to_char(max(occurred_on), 'YYYY-MM-DD') as max").
		Scan(&row).Error; err != nil {
		return "", "", false, fmt.Errorf("expense bounds: %w", err)
	}
	if row.Min == nil || row.Max == nil {
		return "", "", false, nil
	}
	nowDate := now.In(location).Format("2006-01-02")
	maxDate = *row.Max
	if maxDate > nowDate {
		maxDate = nowDate
	}
	if *row.Min > maxDate {
		// Every active row is dated after now (test fixtures or a bad
		// entry) -- there is no usable historical range yet.
		return "", "", false, nil
	}
	return *row.Min, maxDate, true, nil
}

// NormalizeCreate validates and canonicalizes a create payload and returns
// the fingerprint used for idempotent source retries.
