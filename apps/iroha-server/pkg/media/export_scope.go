package media

import (
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ExportScope selects the dated window one public export covers. The zero
// value means "every record". Undated selects only records whose completion
// date, start date and provider list-entry time are all unknown; FromDate/
// ToDate bound one calendar year, from inclusive to exclusive as plain dates, so
// the session timezone cannot move a row into another year. A scope only ever
// narrows an export: it never changes what a row means beyond the published
// resolution order (datedMedia).
type ExportScope struct {
	All      bool
	Undated  bool
	FromDate *time.Time
	ToDate   *time.Time
	// Zone is the server's calendar timezone (IROHA_TIMEZONE): a provider's
	// list-entry instant is filed by its calendar date in this zone, the same
	// way the daily and activity summaries bucket their own instants. The year
	// bounds are already calendar dates, so a zone only moves a provider instant
	// across a boundary, never a date the source itself supplied.
	Zone string
}

// AllYears is the scope that keeps every record, the pre-scope behavior.
func AllYears(zone string) ExportScope { return ExportScope{All: true, Zone: zone} }

// NewYearScope bounds one calendar year: January 1st inclusive to January 1st
// of the following year exclusive, as calendar dates.
func NewYearScope(year int, zone string) ExportScope {
	from := time.Date(year, time.January, 1, 0, 0, 0, 0, time.UTC)
	to := from.AddDate(1, 0, 0)
	return ExportScope{FromDate: &from, ToDate: &to, Zone: zone}
}

// NewUndatedScope selects the records with no usable date: the reading
// archive's "date unavailable" bucket.
func NewUndatedScope(zone string) ExportScope { return ExportScope{Undated: true, Zone: zone} }

// calendarZone is the zone provider instants are converted in. An unset zone
// keeps the pre-scope behavior of reading them as UTC dates rather than
// inventing one from the server's clock at query time.
func (s ExportScope) calendarZone() string {
	if s.Zone == "" {
		return time.UTC.String()
	}
	return s.Zone
}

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

// dateSQL is one SQL fragment together with the arguments it binds, in the
// order the fragment uses them. The provider expression binds its zone as a
// parameter, so every fragment states its own arguments and a caller stitching
// fragments together cannot reorder them.
type dateSQL struct {
	sql  string
	args []any
}

// stitch joins fragments with a separator, keeping their arguments in order.
func stitch(separator string, fragments ...dateSQL) dateSQL {
	var builder strings.Builder
	args := make([]any, 0, len(fragments))
	for index, fragment := range fragments {
		if index > 0 {
			builder.WriteString(separator)
		}
		builder.WriteString(fragment.sql)
		args = append(args, fragment.args...)
	}
	return dateSQL{sql: builder.String(), args: args}
}

// labeled names one fragment's column, keeping its arguments.
func labeled(fragment dateSQL, alias string) dateSQL {
	return dateSQL{sql: fragment.sql + " AS " + alias, args: fragment.args}
}

// providerRecordedDate is the provider's own last recorded time for the item's
// list entry, as a calendar date in zone: tb_media_state_history's
// provider_recorded_at is written from the source's list-update field (AniList
// MediaList.updatedAt, apps/iroha-imports/media_import_state.go), never from
// Iroha's own created_at/updated_at. A row from the source the current progress
// projection follows is preferred, because that is the source the item's status
// and dates already come from; with none of those recorded, any source's latest
// record stands in. The instant is converted with the configured zone, as
// daily/service.go and activities/summary.go convert their own instants.
func providerRecordedDate(zone string) dateSQL {
	return dateSQL{
		sql: `(select (history.provider_recorded_at at time zone ?)::date
		from tb_media_state_history as history
		where history.media_item_id = item.id and history.provider_recorded_at is not null
		order by (history.source_kind = progress.source_kind) desc,
			history.provider_recorded_at desc, history.id desc
		limit 1)`,
		args: []any{zone},
	}
}

// Day-precision progress dates: the source's value only when the source also
// supplied the day, so a month- or year-precision date is never promoted to its
// representative first day.
const (
	completedDaySQL = `case when progress.completed_on_precision = '` + DatePrecisionDay + `' then progress.completed_on_value end`
	startedDaySQL   = `case when progress.started_on_precision = '` + DatePrecisionDay + `' then progress.started_on_value end`
)

// byFamily composes one archive expression from the form a book row takes and
// the form every other published family takes. Books are the exception because
// the reading tab lists a book only by its day-precision completion date
// (packages/iroha-shared/src/theme-ui/components/public-reading.ts), so filing one
// by a coarse date or by its provider's list-entry time would put it in a year
// the tab cannot show and drop it out of the undated group. Every caller reads
// the date from here, so the scope, the year index, the undated count, the score
// buckets and the ordering cannot disagree about which family a date belongs to.
func byFamily(books, others dateSQL) dateSQL {
	bookTypes := familyMediaTypes["book"]
	args := make([]any, 0, 1+len(books.args)+len(others.args))
	args = append(args, bookTypes)
	args = append(args, books.args...)
	args = append(args, others.args...)
	return dateSQL{
		sql:  "case when item.media_type in (?) then " + books.sql + " else " + others.sql + " end",
		args: args,
	}
}

// booksDate is the date a book is filed under: the completion day when it has
// day precision, otherwise the start day when it has day precision, otherwise
// no date at all. It is the pre-resolution-order expression, kept for books
// alone, and it is also the ordering position of a book: a book has no coarse
// date to move to the end of its period.
func booksDate() dateSQL {
	return dateSQL{sql: "coalesce(" + completedDaySQL + ", " + startedDaySQL + ")"}
}

// datedMedia is the calendar date an export files, scopes and orders a record
// under. Every published family but books resolves it in order: the completion
// date at any precision, the start date at any precision, then the provider's
// list-entry update; a coarse date is filed at the first day of its month or
// year, which is a representative value only, because nothing user-facing
// renders it as that day (the published date_precision says how much of it the
// source supplied). Books keep their own rule (booksDate). Only a record with
// none of its family's fields is undated.
func datedMedia(zone string) dateSQL {
	provider := providerRecordedDate(zone)
	others := dateSQL{
		sql:  "coalesce(progress.completed_on_value, progress.started_on_value, " + provider.sql + ")",
		args: provider.args,
	}
	return byFamily(booksDate(), others)
}

// dateBasis names which field datedMedia resolved for the row, so the archive
// can label a logged date differently from a finished one. A book is never
// dated by a list update, so a book filed undated has no basis either.
func dateBasis(zone string) dateSQL {
	provider := providerRecordedDate(zone)
	books := dateSQL{sql: `case
		when progress.completed_on_precision = '` + DatePrecisionDay + `' then '` + DateBasisCompleted + `'
		when progress.started_on_precision = '` + DatePrecisionDay + `' then '` + DateBasisStarted + `'
	end`}
	others := dateSQL{
		sql: `case
		when progress.completed_on_value is not null then '` + DateBasisCompleted + `'
		when progress.started_on_value is not null then '` + DateBasisStarted + `'
		when ` + provider.sql + ` is not null then '` + DateBasisListUpdated + `'
	end`,
		args: provider.args,
	}
	return byFamily(books, others)
}

// datePrecision is how much of the date the source supplied. A provider record
// time is an instant, so a logged date is always day precision, and a book's
// date is only ever day precision or absent.
func datePrecision(zone string) dateSQL {
	provider := providerRecordedDate(zone)
	books := dateSQL{sql: `case
		when progress.completed_on_precision = '` + DatePrecisionDay + `' then '` + DatePrecisionDay + `'
		when progress.started_on_precision = '` + DatePrecisionDay + `' then '` + DatePrecisionDay + `'
	end`}
	others := dateSQL{
		sql: `case
		when progress.completed_on_value is not null then progress.completed_on_precision
		when progress.started_on_value is not null then progress.started_on_precision
		when ` + provider.sql + ` is not null then '` + DatePrecisionDay + `'
	end`,
		args: provider.args,
	}
	return byFamily(books, others)
}

// filedDateSelect selects the date a record is filed under beside the basis and
// precision of that date, so a published row says what its date is rather than
// leaving a coarse or provider-recorded one to look like a completion.
func filedDateSelect(zone string) dateSQL {
	return stitch(", ",
		labeled(datedMedia(zone), "filed_on"),
		labeled(dateBasis(zone), "date_basis"),
		labeled(datePrecision(zone), "date_precision"))
}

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

// datedMediaSort is the order key of one record: the date it is filed under,
// with a coarse date moved to the end of its own month or year (see
// coarseLastDayExpr). Membership in a year, the undated bucket and the counts
// still use datedMedia: only the ordering position of a partial date moves. A
// book has no coarse date and no logged one, so its order key is its filed
// date: a book the reading tab cannot place stays with the undated rows.
func datedMediaSort(zone string) dateSQL {
	provider := providerRecordedDate(zone)
	others := dateSQL{
		sql: `coalesce(
		` + coarseLastDayExpr("progress.completed_on_value", "progress.completed_on_precision") + `,
		` + coarseLastDayExpr("progress.started_on_value", "progress.started_on_precision") + `,
		` + provider.sql + `)`,
		args: provider.args,
	}
	return byFamily(booksDate(), others)
}

// apply adds the scope's WHERE clause.
func (s ExportScope) apply(db *gorm.DB) *gorm.DB {
	dated := datedMedia(s.calendarZone())
	switch {
	case s.Undated:
		return db.Where(dated.sql+" IS NULL", dated.args...)
	case s.All:
		return db
	default:
		from, to := datedBound(dated, ">= ?", s.FromDate), datedBound(dated, "< ?", s.ToDate)
		bound := stitch(" AND ", from, to)
		return db.Where(bound.sql, bound.args...)
	}
}

// datedBound is datedMedia restricted to one bound, with the bound bound too.
func datedBound(dated dateSQL, operator string, bound *time.Time) dateSQL {
	args := make([]any, 0, len(dated.args)+1)
	args = append(args, dated.args...)
	args = append(args, bound)
	return dateSQL{sql: dated.sql + " " + operator, args: args}
}

// order is newest first, undated rows last, with the id as the total tiebreak.
func (s ExportScope) order() clause.OrderBy {
	sort := datedMediaSort(s.calendarZone())
	return clause.OrderBy{Expression: clause.Expr{SQL: sort.sql + " DESC NULLS LAST, item.id DESC", Vars: sort.args}}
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
// this one query, over one family map, one visibility rule and one dated
// expression, so neither can describe rows that its part does not serve.
func (s *Service) publicFamilyCounts(zone string, byYear, undated bool) ([]MediaYearCount, error) {
	dated := datedMedia(zone)
	familySQL, familyArgs := publicFamilyCase()
	selectYear := dateSQL{}
	condition := dated.sql + " is not null"
	groupBy, orderBy := "1", "1"
	if undated {
		condition = dated.sql + " is null"
	}
	if byYear {
		year := labeled(dateSQL{sql: "extract(year from " + dated.sql + ")::int", args: dated.args}, "year")
		selectYear = dateSQL{sql: year.sql + ", ", args: year.args}
		groupBy, orderBy = "1, 2", "1 desc"
	}
	args := make([]any, 0, len(selectYear.args)+len(familyArgs)+len(dated.args)+len(publicMediaArgs()))
	args = append(args, selectYear.args...)
	args = append(args, familyArgs...)
	args = append(args, dated.args...)
	args = append(args, publicMediaArgs()...)
	var rows []MediaYearCount
	err := s.db.Raw(`select `+selectYear.sql+familySQL+` as family,
		count(*)::int as count
	from tb_media_items AS item
	join tb_media_progress AS progress ON progress.media_item_id = item.id
	where `+condition+`
		and `+publicMediaSQL+`
	group by `+groupBy+`
	order by `+orderBy, args...).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	return rows, nil
}

// PublicYearCounts counts public records per family and calendar year, using
// the same family map, visibility rule and zone as the exports themselves.
// Undated records are not counted here: they belong to the undated bucket, not
// to a year.
func (s *Service) PublicYearCounts(zone string) ([]MediaYearCount, error) {
	return s.publicFamilyCounts(zone, true, false)
}

// PublicUndatedCounts counts public records per family with no usable date,
// from the same query as PublicYearCounts with the dated filter inverted. A
// family with no undated record is absent from the result rather than a zero
// row; the caller reads absence as zero.
func (s *Service) PublicUndatedCounts(zone string) ([]MediaUndatedCount, error) {
	rows, err := s.publicFamilyCounts(zone, false, true)
	if err != nil {
		return nil, err
	}
	counts := make([]MediaUndatedCount, 0, len(rows))
	for _, row := range rows {
		counts = append(counts, MediaUndatedCount{Family: row.Family, Count: row.Count})
	}
	return counts, nil
}
