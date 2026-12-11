package expenses

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-runtime/models"
	"github.com/azusachino/iroha/apps/iroha-runtime/revisions"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	defaultPageLimit = 50
	maxPageLimit     = 100
	maxMerchantLen   = 200
	maxNoteLen       = 2000
	maxItemNameLen   = 200
	maxAccountKeyLen = 100
	maxSourceKindLen = 50
	maxSourceRefLen  = 200
)

const (
	KindExpense = "expense"
	KindRefund  = "refund"
)

var (
	ErrInvalidExpense = errors.New("invalid expense")
	ErrNotFound       = gorm.ErrRecordNotFound
	ErrSourceConflict = errors.New("expense source identity conflict")
	ErrDeleted        = errors.New("expense is deleted")
)

// Item is a descriptive receipt item. The top-level amount remains
// authoritative and item amounts do not need to sum to it.
type Item struct {
	Name        string `json:"name"`
	AmountMinor *int64 `json:"amount_minor,omitempty"`
}

// Source identifies the client-side create identity used for safe retries.
type Source struct {
	Kind string `json:"kind"`
	Ref  string `json:"ref"`
}

// CreateInput is the canonical expense create payload before normalization.
type CreateInput struct {
	OccurredOn             time.Time
	AccountKey             string
	Kind                   string
	RefundOfExpenseID      *uuid.UUID
	OriginalTransactionRef string
	Currency               string
	AmountMinor            int64
	Category               string
	Merchant               string
	Note                   string
	Items                  []Item
	Source                 Source
}

// ReplaceInput contains every mutable expense field. Source identity and the
// original create fingerprint are deliberately absent.
type ReplaceInput struct {
	OccurredOn             time.Time
	AccountKey             string
	Kind                   string
	RefundOfExpenseID      *uuid.UUID
	OriginalTransactionRef string
	Currency               string
	AmountMinor            int64
	Category               string
	Merchant               string
	Note                   string
	Items                  []Item
}

// CreateResult distinguishes a newly inserted row from an idempotent retry.
type CreateResult struct {
	Expense models.Expense
	Created bool
}

// Page is one deterministic keyset page of active expenses.
type Page struct {
	Items      []models.Expense
	NextCursor *Cursor
	HasMore    bool
}

// ListFilters selects active expenses. From is inclusive and To is exclusive.
type ListFilters struct {
	From       *time.Time
	To         *time.Time
	AccountKey string
	Kind       string
	Currency   string
	Category   string
	Limit      int
	Cursor     *Cursor
}

// Service owns canonical expense persistence and source-identity semantics.
type Service struct {
	db *gorm.DB
}

func NewService(db *gorm.DB) *Service {
	return &Service{db: db}
}

// WithDB returns a read-only service view backed by db. Report assembly uses
// this to bind all domain queries to one database snapshot.
func (s *Service) WithDB(db *gorm.DB) *Service {
	copy := *s
	copy.db = db
	return &copy
}

// PeriodExpenses exposes active canonical expense rows to server-side metric
// resolvers. It preserves minor-unit integers and never performs currency
// conversion.

func (s *Service) Create(input CreateInput) (CreateResult, error) {
	normalized, fingerprint, err := NormalizeCreate(input)
	if err != nil {
		return CreateResult{}, err
	}
	id, err := ids.New()
	if err != nil {
		return CreateResult{}, err
	}
	now := time.Now().UTC()
	itemsJSON, err := json.Marshal(normalized.Items)
	if err != nil {
		return CreateResult{}, fmt.Errorf("marshal expense items: %w", err)
	}
	row := models.Expense{
		ID: id, OccurredOn: normalized.OccurredOn, AccountKey: normalized.AccountKey, Kind: normalized.Kind, Currency: normalized.Currency,
		AmountMinor: normalized.AmountMinor, Category: normalized.Category,
		Merchant: normalized.Merchant, Note: normalized.Note, ItemsJSON: itemsJSON,
		SourceKind: normalized.Source.Kind, SourceRef: normalized.Source.Ref, RefundOfExpenseID: normalized.RefundOfExpenseID, OriginalTransactionRef: normalized.OriginalTransactionRef,
		CreateFingerprint: fingerprint, CreatedAt: now, UpdatedAt: now,
	}
	var result CreateResult
	err = s.db.Transaction(func(tx *gorm.DB) error {
		insert := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&row)
		if insert.Error != nil {
			return insert.Error
		}
		if insert.RowsAffected == 1 {
			if err := revisions.Bump(tx, revisions.NamespaceExpenses, revisions.NamespaceMetrics, revisions.NamespaceReports); err != nil {
				return err
			}
			result = CreateResult{Expense: row, Created: true}
			return nil
		}

		var existing models.Expense
		if err := tx.Where("account_key = ? and source_kind = ? and source_ref = ?", row.AccountKey, row.SourceKind, row.SourceRef).First(&existing).Error; err != nil {
			return err
		}
		if existing.DeletedAt != nil {
			return ErrDeleted
		}
		if existing.CreateFingerprint != fingerprint {
			return ErrSourceConflict
		}
		result = CreateResult{Expense: existing}
		return nil
	})
	return result, err
}

func (s *Service) List(filters ListFilters) (Page, error) {
	limit := filters.Limit
	if limit <= 0 || limit > maxPageLimit {
		limit = defaultPageLimit
	}
	query := s.db.Model(&models.Expense{}).Where("deleted_at is null")
	if filters.From != nil {
		query = query.Where("occurred_on >= ?", dateOnly(*filters.From))
	}
	if filters.To != nil {
		query = query.Where("occurred_on < ?", dateOnly(*filters.To))
	}
	if filters.AccountKey != "" {
		query = query.Where("account_key = ?", normalizeAccountKey(filters.AccountKey))
	}
	if filters.Kind != "" {
		query = query.Where("kind = ?", normalizeKind(filters.Kind))
	}
	if filters.Currency != "" {
		query = query.Where("currency = ?", strings.ToUpper(strings.TrimSpace(filters.Currency)))
	}
	if filters.Category != "" {
		query = query.Where("category = ?", strings.ToLower(strings.TrimSpace(filters.Category)))
	}
	if filters.Cursor != nil {
		query = query.Where("(occurred_on, id) < (?, ?)", dateOnly(filters.Cursor.OccurredOn), filters.Cursor.ID)
	}
	var rows []models.Expense
	if err := query.Order("occurred_on desc, id desc").Limit(limit + 1).Find(&rows).Error; err != nil {
		return Page{}, err
	}
	page := Page{Items: rows}
	if len(rows) > limit {
		page.Items = rows[:limit]
		page.HasMore = true
		last := page.Items[len(page.Items)-1]
		page.NextCursor = &Cursor{OccurredOn: last.OccurredOn, ID: last.ID}
	}
	return page, nil
}

func (s *Service) Get(id uuid.UUID) (models.Expense, error) {
	var row models.Expense
	if err := s.db.First(&row, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return models.Expense{}, ErrNotFound
		}
		return models.Expense{}, err
	}
	if row.DeletedAt != nil {
		return models.Expense{}, ErrDeleted
	}
	return row, nil
}

func (s *Service) Replace(id uuid.UUID, input ReplaceInput) (models.Expense, error) {
	normalized, err := NormalizeReplace(input)
	if err != nil {
		return models.Expense{}, err
	}
	now := time.Now().UTC()
	itemsJSON, err := json.Marshal(normalized.Items)
	if err != nil {
		return models.Expense{}, fmt.Errorf("marshal expense items: %w", err)
	}
	var row models.Expense
	err = s.db.Transaction(func(tx *gorm.DB) error {
		result := tx.Model(&models.Expense{}).Where("id = ? and deleted_at is null", id).Updates(map[string]any{
			"occurred_on": normalized.OccurredOn, "account_key": normalized.AccountKey, "kind": normalized.Kind, "currency": normalized.Currency,
			"amount_minor": normalized.AmountMinor, "category": normalized.Category,
			"merchant": normalized.Merchant, "note": normalized.Note,
			"items_json": itemsJSON, "refund_of_expense_id": normalized.RefundOfExpenseID, "original_transaction_ref": normalized.OriginalTransactionRef, "updated_at": now,
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 0 {
			return s.lookupMissingOrDeleted(id)
		}
		if err := revisions.Bump(tx, revisions.NamespaceExpenses, revisions.NamespaceMetrics, revisions.NamespaceReports); err != nil {
			return err
		}
		return tx.First(&row, "id = ?", id).Error
	})
	return row, err
}

func (s *Service) Delete(id uuid.UUID) error {
	now := time.Now().UTC()
	var result *gorm.DB
	err := s.db.Transaction(func(tx *gorm.DB) error {
		result = tx.Model(&models.Expense{}).Where("id = ? and deleted_at is null", id).Updates(map[string]any{
			"deleted_at": now, "updated_at": now,
		})
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected == 1 {
			return revisions.Bump(tx, revisions.NamespaceExpenses, revisions.NamespaceMetrics, revisions.NamespaceReports)
		}
		return nil
	})
	if err != nil {
		return err
	}
	if result.RowsAffected == 1 {
		return nil
	}
	var row models.Expense
	if err := s.db.First(&row, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrNotFound
		}
		return err
	}
	return nil
}

func (s *Service) lookupMissingOrDeleted(id uuid.UUID) error {
	var row models.Expense
	if err := s.db.First(&row, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrNotFound
		}
		return err
	}
	if row.DeletedAt != nil {
		return ErrDeleted
	}
	return ErrNotFound
}
