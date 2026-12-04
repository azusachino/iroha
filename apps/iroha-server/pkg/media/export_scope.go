package media

import (
	"time"

	"gorm.io/gorm"
)

// ExportScope selects the dated window one public export covers. The zero
// value means "every record". Undated selects only records whose completion
// and start dates are both unknown; FromDate/ToDate bound one calendar year,
// from inclusive to exclusive as plain dates, so the session timezone cannot
// move a row into another year. A scope only ever narrows an export: it never
// changes what a row means or fills a missing date in.
type ExportScope struct {
	All      bool
	Undated  bool
	FromDate *time.Time
	ToDate   *time.Time
}

// AllYears is the scope that keeps every record, the pre-scope behavior.
func AllYears() ExportScope { return ExportScope{All: true} }

// NewYearScope bounds one calendar year: January 1st inclusive to January 1st
// of the following year exclusive, as calendar dates.
func NewYearScope(year int) ExportScope {
	from := time.Date(year, time.January, 1, 0, 0, 0, 0, time.UTC)
	to := from.AddDate(1, 0, 0)
	return ExportScope{FromDate: &from, ToDate: &to}
}

// NewUndatedScope selects the records with no usable date: the reading
// archive's "date unavailable" bucket.
func NewUndatedScope() ExportScope { return ExportScope{Undated: true} }

// datedMediaExpr is the calendar date an export scopes and orders by: the
// completion day when it has day precision, otherwise the start day. Month or
// year precision is deliberately not promoted, because no date is inferred.
const datedMediaExpr = `coalesce(
		case when progress.completed_on_precision = 'day' then progress.completed_on_value end,
		case when progress.started_on_precision = 'day' then progress.started_on_value end)`

// apply adds the scope's WHERE clause.
func (s ExportScope) apply(db *gorm.DB) *gorm.DB {
	switch {
	case s.Undated:
		return db.Where(datedMediaExpr + " IS NULL")
	case s.All:
		return db
	default:
		return db.Where(datedMediaExpr+" >= ? AND "+datedMediaExpr+" < ?", s.FromDate, s.ToDate)
	}
}

// order is newest first, undated rows last, with the id as the total tiebreak.
func (s ExportScope) order() string {
	return datedMediaExpr + " DESC NULLS LAST, item.id DESC"
}
