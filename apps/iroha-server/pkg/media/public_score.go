package media

import "strconv"

// Score bucket constants. A public score is the provider's rating normalised
// onto a 0-10 scale, and the archive publishes only how many titles land in
// each bucket: the bucket index is the whole public vocabulary, so a per-title
// score has no field to reach the archive through.
const (
	// ScoreBucketCount is how many buckets a normalised 0-10 score falls into.
	// Index i holds (i, i+1], so index 0 is the only one a score of exactly 0
	// can occupy and index 9 is the only one a perfect score can.
	ScoreBucketCount = 10
	// ScoreScopeAll names the counts that cover every public record, dated or
	// undated, instead of one calendar year.
	ScoreScopeAll = "all"
)

// PublicFamilyNames is the published family set: every name a part, a year
// count or a score bucket can use, in the archive's own order. A caller that
// must name every family (a meta object with a key per family) reads this list
// instead of restating it, so a family added to publicFamilies cannot be
// advertised by one index and forgotten by another.
func PublicFamilyNames() []string {
	names := make([]string, 0, len(publicFamilies))
	for _, family := range publicFamilies {
		names = append(names, family.name)
	}
	return names
}

// MediaScoreCount is how many public records of one family fall in one score
// bucket: in one calendar year when Year is set, otherwise across every public
// record. A nil Bucket counts the records that carry no rating at all, which is
// what makes a scope's bucket total plus its unrated count equal its part rows.
type MediaScoreCount struct {
	Family string `gorm:"column:family"`
	Year   *int   `gorm:"column:year"`
	Bucket *int   `gorm:"column:bucket"`
	Count  int    `gorm:"column:count"`
}

// PublicScoreCounts counts the public records of every published family in
// each normalised score bucket, per calendar year and across every year. It
// runs the same family map, visibility rule and dated expression as the parts
// and the year index, so a bucket cannot describe rows its part does not serve.
// A row's rating is the one its latest rated state carries — the same
// "most recent rating wins" rule the private aggregates apply — because
// tb_media_progress, the row the parts are projected from, stores no rating of
// its own.
func (s *Service) PublicScoreCounts(zone string) ([]MediaScoreCount, error) {
	byYear, err := s.publicScoreCounts(zone, true)
	if err != nil {
		return nil, err
	}
	everyYear, err := s.publicScoreCounts(zone, false)
	if err != nil {
		return nil, err
	}
	return append(byYear, everyYear...), nil
}

// publicScoreCounts counts one dimension: by calendar year when byYear is set,
// otherwise across every public record. Undated records belong only to the
// every-year dimension, because they name no calendar year.
func (s *Service) publicScoreCounts(zone string, byYear bool) ([]MediaScoreCount, error) {
	source := scoreSourceSQL(zone)
	yearColumn, condition, groupBy := "null::int", "", "1, 3"
	if byYear {
		yearColumn, condition, groupBy = "extract(year from filed_on)::int", " where filed_on is not null", "1, 2, 3"
	}
	var rows []MediaScoreCount
	err := s.db.Raw(source.sql+`
		select family, `+yearColumn+` as year, `+scoreBucketSQL()+` as bucket,
			count(*)::int as count
		from public_items`+condition+`
		group by `+groupBy, source.args...).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	return rows, nil
}

// scoreBucketSQL maps a normalised 0-10 rating onto its bucket index. A rating
// above its own scale is clamped into the top bucket rather than dropped, and a
// rating with no usable scale stays NULL so it groups with the unrated rows —
// the null case is stated explicitly because Postgres's least/greatest ignore
// NULL arguments and would otherwise file an unrated title as a zero score.
func scoreBucketSQL() string {
	return `(case when normalized_rating is null then null
		else least(greatest(ceil(normalized_rating) - 1, 0), ` + strconv.Itoa(ScoreBucketCount-1) + `) end)::int`
}

// scoreSourceSQL is the relation every score count starts from: one row per
// public item, with the family it is published under, the date the archive
// files it under and the rating its latest rated state carries.
func scoreSourceSQL(zone string) dateSQL {
	dated := datedMedia(zone)
	familySQL, familyArgs := publicFamilyCase()
	source := dateSQL{
		sql: `with latest_ratings as (
		select distinct on (media_item_id)
			media_item_id,
			rating / nullif(rating_scale, 0) * 10 as normalized_rating
		from (
			select media_item_id, rating, rating_scale, observed_at as rated_at, created_at, id
			from tb_media_state_history
			where rating is not null and rating_scale is not null
			union all
			select media_item_id, rating, rating_scale, event_at as rated_at, created_at, id
			from tb_media_consumption_events
			where rating is not null and rating_scale is not null
		) as ratings
		order by media_item_id, rated_at desc, created_at desc, id desc
	), public_items as (
		select ` + familySQL + ` as family,
			` + dated.sql + ` as filed_on,
			latest_ratings.normalized_rating as normalized_rating
		from tb_media_items as item
		join tb_media_progress as progress on progress.media_item_id = item.id
		left join latest_ratings on latest_ratings.media_item_id = item.id
		where ` + publicMediaSQL + `
	)`,
		args: []any{},
	}
	source.args = append(source.args, familyArgs...)
	source.args = append(source.args, dated.args...)
	source.args = append(source.args, publicMediaArgs()...)
	return source
}
