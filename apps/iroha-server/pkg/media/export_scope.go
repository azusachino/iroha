package media

import (
	"strings"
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

// MediaYearCount is the number of public records one family holds in one
// calendar year. It feeds the archive's year list, so a visitor can choose a
// year without the page having fetched that year's part first.
type MediaYearCount struct {
	Year   int    `gorm:"column:year"`
	Family string `gorm:"column:family"`
	Count  int    `gorm:"column:count"`
}

// MediaUndatedCount is the number of public records one family holds with no
// usable date. It feeds the archive's "date unavailable" group, so a visitor
// can open that group without the page having fetched the undated part first.
type MediaUndatedCount struct {
	Family string `gorm:"column:family"`
	Count  int    `gorm:"column:count"`
}

// publicFamilyCase names the published family each public row belongs to,
// generated from publicFamilies — the same map ExportFamily filters by — so the
// indexes cannot group a family by one type list while its part serves another.
// Every row publicMediaSQL admits belongs to exactly one family, so there is no
// catch-all bucket for a type no part publishes.
func publicFamilyCase() (string, []any) {
	var sql strings.Builder
	sql.WriteString("case")
	args := make([]any, 0, len(publicFamilies))
	for _, family := range publicFamilies {
		sql.WriteString(" when item.media_type in (?) then '" + family.name + "'")
		args = append(args, family.types)
	}
	sql.WriteString(" end")
	return sql.String(), args
}

// publicFamilyCounts counts public records per published family: by calendar
// year when byYear is set, otherwise grouped by family alone, over the undated
// records when undated is set. The year index and the undated index both run
// this one query, over one family map and one visibility rule, so neither can
// describe rows that its part does not serve.
func (s *Service) publicFamilyCounts(byYear, undated bool) ([]MediaYearCount, error) {
	familySQL, args := publicFamilyCase()
	args = append(args, publicMediaArgs()...)
	where, groupBy, orderBy := datedMediaExpr+" is not null", "1", "1"
	selectYear := ""
	if undated {
		where = datedMediaExpr + " is null"
	}
	if byYear {
		selectYear = "extract(year from " + datedMediaExpr + ")::int as year, "
		groupBy, orderBy = "1, 2", "1 desc"
	}
	var rows []MediaYearCount
	err := s.db.Raw(`select `+selectYear+familySQL+` as family,
		count(*)::int as count
	from tb_media_items AS item
	join tb_media_progress AS progress ON progress.media_item_id = item.id
	where `+where+`
		and `+publicMediaSQL+`
	group by `+groupBy+`
	order by `+orderBy, args...).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	return rows, nil
}

// PublicYearCounts counts public records per family and calendar year, using
// the same family map and visibility rule as the exports themselves. Undated
// records are not counted here: they belong to the undated bucket, not to a
// year.
func (s *Service) PublicYearCounts() ([]MediaYearCount, error) {
	return s.publicFamilyCounts(true, false)
}

// PublicUndatedCounts counts public records per family with no usable date,
// from the same query as PublicYearCounts with the dated filter inverted. A
// family with no undated record is absent from the result rather than a zero
// row; the caller reads absence as zero.
func (s *Service) PublicUndatedCounts() ([]MediaUndatedCount, error) {
	rows, err := s.publicFamilyCounts(false, true)
	if err != nil {
		return nil, err
	}
	counts := make([]MediaUndatedCount, 0, len(rows))
	for _, row := range rows {
		counts = append(counts, MediaUndatedCount{Family: row.Family, Count: row.Count})
	}
	return counts, nil
}
