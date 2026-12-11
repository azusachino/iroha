package media

import (
	"strings"
	"time"

	"gorm.io/gorm"
)

// ExportScope selects the dated window one public export covers. The zero
// value means "every record". Undated selects only records whose completion
// date, start date and provider list-entry time are all unknown; FromDate/
// ToDate bound one calendar year, from inclusive to exclusive as plain dates, so
// the session timezone cannot move a row into another year. A scope only ever
// narrows an export: it never changes what a row means beyond the published
// resolution order (datedMediaExpr).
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

// Public date bases: the field a record's archive date was resolved from. A row
// published in the archive states which one it is filed under, so a reader can
// tell a finished date from a logged one.
const (
	DateBasisCompleted   = "completed"
	DateBasisStarted     = "started"
	DateBasisListUpdated = "list_updated"
)

// DatePrecisions are the calendar parts a source may supply, coarse to exact.
const (
	DatePrecisionDay   = "day"
	DatePrecisionMonth = "month"
	DatePrecisionYear  = "year"
)

// providerRecordedDateExpr is the provider's own last recorded time for the
// item's list entry, as a UTC calendar date: tb_media_state_history's
// provider_recorded_at is written from the source's list-update field (AniList
// MediaList.updatedAt, apps/iroha-imports/media_import_state.go), never from
// Iroha's own created_at/updated_at. A row from the source the current progress
// projection follows is preferred, because that is the source the item's status
// and dates already come from; with none of those recorded, any source's latest
// record stands in.
const providerRecordedDateExpr = `(select (history.provider_recorded_at at time zone 'UTC')::date
		from tb_media_state_history as history
		where history.media_item_id = item.id and history.provider_recorded_at is not null
		order by (history.source_kind = progress.source_kind) desc,
			history.provider_recorded_at desc, history.id desc
		limit 1)`

// datedMediaExpr is the calendar date an export files, scopes and orders a
// record under, resolved in order: the completion date at any precision, the
// start date at any precision, then the provider's list-entry update. A coarse
// date is filed at the first day of its month or year, which is a representative
// value only: nothing user-facing renders it as that day (the published
// date_precision says how much of it the source supplied). Only a record with
// none of the three is undated.
const datedMediaExpr = `coalesce(progress.completed_on_value, progress.started_on_value, ` + providerRecordedDateExpr + `)`

// dateBasisExpr names which field datedMediaExpr resolved for the row, so the
// archive can label a logged date differently from a finished one.
const dateBasisExpr = `case
		when progress.completed_on_value is not null then '` + DateBasisCompleted + `'
		when progress.started_on_value is not null then '` + DateBasisStarted + `'
		when ` + providerRecordedDateExpr + ` is not null then '` + DateBasisListUpdated + `'
	end`

// datePrecisionExpr is how much of the date the source supplied. A provider
// record time is an instant, so a logged date is always day precision.
const datePrecisionExpr = `case
		when progress.completed_on_value is not null then progress.completed_on_precision
		when progress.started_on_value is not null then progress.started_on_precision
		when ` + providerRecordedDateExpr + ` is not null then '` + DatePrecisionDay + `'
	end`

// filedDateSelectSQL selects the date a record is filed under beside the basis
// and precision of that date, so a published row says what its date is rather
// than leaving a coarse or provider-recorded one to look like a completion.
const filedDateSelectSQL = datedMediaExpr + " AS filed_on, " +
	dateBasisExpr + " AS date_basis, " +
	datePrecisionExpr + " AS date_precision"

// coarseLastDayExpr is the last day of a partial date's own month or year: the
// ordering position of a date the source did not give a day for. It orders a
// coarse date at the end of its month or year instead of at its representative
// first day, which would read as the oldest record of that period.
func coarseLastDayExpr(valueColumn, precisionColumn string) string {
	return `case ` + precisionColumn + `
		when '` + DatePrecisionDay + `' then ` + valueColumn + `
		when '` + DatePrecisionMonth + `' then (date_trunc('month', ` + valueColumn + `) + interval '1 month - 1 day')::date
		when '` + DatePrecisionYear + `' then make_date(extract(year from ` + valueColumn + `)::int, 12, 31)
	end`
}

// datedMediaSortExpr is the order key of one record: the date it is filed under,
// with a coarse date moved to the end of its own month or year (see
// coarseLastDayExpr). Membership in a year, the undated bucket and the counts
// still use datedMediaExpr: only the ordering position of a partial date moves.
var datedMediaSortExpr = `coalesce(
		` + coarseLastDayExpr("progress.completed_on_value", "progress.completed_on_precision") + `,
		` + coarseLastDayExpr("progress.started_on_value", "progress.started_on_precision") + `,
		` + providerRecordedDateExpr + `)`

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
	return datedMediaSortExpr + " DESC NULLS LAST, item.id DESC"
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
