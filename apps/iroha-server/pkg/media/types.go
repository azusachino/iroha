package media

import (
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const defaultPageLimit = 50

type Service struct {
	db *gorm.DB
}

// WithDB returns a read-only service view backed by db. Report assembly uses
// this to bind all domain queries to one database snapshot.
func (s *Service) WithDB(db *gorm.DB) *Service {
	copy := *s
	copy.db = db
	return &copy
}

type ListFilters struct {
	Status        string
	MediaType     string
	Family        string
	CompletedYear *int
	Limit         int
	Cursor        *Cursor
}

// familyMediaTypes maps a coarse family filter to the granular media_type
// values the sync stores, so the UI can offer an anime/manga-books/games filter.
var familyMediaTypes = map[string][]string{
	"anime":      {"anime_season", "movie", "ona", "ova", "special"},
	"manga_book": {"manga", "one_shot", "light_novel"},
	"book":       {"book"},
	"game":       {"game"},
}

func IsFamily(value string) bool {
	_, ok := familyMediaTypes[value]
	return ok
}

type Item struct {
	ID                   uuid.UUID
	Title                string
	MediaType            string
	ItemRole             string
	CoverImageURL        string
	Publisher            string `gorm:"column:publisher"`
	ReadingTimeSeconds   *int   `gorm:"column:reading_time_seconds"`
	Status               *string
	Position             *float64
	Total                *float64
	Unit                 *string
	ProgressPercent      *float64
	LastUpdateAt         time.Time
	Rating               *float64
	RatingScale          *float64
	HiddenFromContinue   bool
	OriginalTitle        string
	EpisodeCount         *int
	ChapterCount         *int
	StartedOnValue       *time.Time
	StartedOnPrecision   string
	CompletedOnValue     *time.Time
	CompletedOnPrecision string
}

type Page struct {
	Items        []Item
	NextCursor   *Cursor
	HasMore      bool
	StatusCounts map[string]int
	ActiveCount  int
}

// Public visibility rules. The public export and the public cover route decide
// what is public from these two predicates, so they cannot drift apart: a book
// is public once completed, and any other published family includes active
// in-progress items but never paused, planned or abandoned ones.
const (
	publicBookSQL   = "item.media_type = 'book' AND progress.status = 'completed'"
	publicFamilySQL = "(progress.status = 'completed' OR (progress.status = 'in_progress' AND NOT coalesce(progress.hidden_from_continue, false)))"
)

// publicMediaSQL is the one definition of "this row is a public media record":
// a completed book, or a published non-book type that is completed or actively
// in progress. The parts, the public cover route and the archive's year and
// undated indexes all apply it, so a count cannot describe a different set of
// rows than the part it indexes. publicMediaArgs binds its single placeholder.
const publicMediaSQL = "((" + publicBookSQL + ") OR (item.media_type IN (?) AND " + publicFamilySQL + "))"

// publicFamilies pairs every published archive family with the media_type list
// the part of that name serves, so a family has one definition of which types
// it holds: the parts filter by this list and the year/undated indexes group by
// it, instead of each restating its own.
var publicFamilies = []struct {
	name  string
	types []string
}{
	{name: "books", types: familyMediaTypes["book"]},
	{name: "anime", types: familyMediaTypes["anime"]},
	{name: "manga", types: familyMediaTypes["manga_book"]},
	{name: "games", types: familyMediaTypes["game"]},
}

func publicMediaArgs() []any {
	return []any{publicCoverMediaTypes()}
}

// publicCoverMediaTypes lists every non-book media_type the public media parts
// publish; books have their own completed-only rule.
func publicCoverMediaTypes() []string {
	types := make([]string, 0, 16)
	for _, family := range []string{"anime", "manga_book", "game"} {
		types = append(types, familyMediaTypes[family]...)
	}
	return types
}

// BookExport is the minimal read model behind the public books projection:
// identity and reading dates only. It deliberately carries no source ids,
// notes, ratings, reading time or progress detail, so nothing private can
// leak through queries built on it.
type BookExport struct {
	ID               uuid.UUID  `gorm:"column:id"`
	Title            string     `gorm:"column:title"`
	OriginalTitle    string     `gorm:"column:original_title"`
	OriginalLanguage string     `gorm:"column:original_language"`
	CoverImageURL    string     `gorm:"column:cover_image_url"`
	AuthorsJSON      string     `gorm:"column:authors_json"`
	Status           string     `gorm:"column:status"`
	StartedOn        *time.Time `gorm:"column:started_on"`
	CompletedOn      *time.Time `gorm:"column:completed_on"`
}

// MediaExport is the minimal read model behind the public anime and games
// projections. Like BookExport it carries no score, provider id or
// resolution metadata: it is read from the already-resolved item row.
// FiledOn is the date the archive files the record under, with DateBasis saying
// which field resolved it and DatePrecision how much of it the source supplied.
// StartedOn/CompletedOn stay day-precision only: a coarse date lives here, never
// promoted into them.
type MediaExport struct {
	ID               uuid.UUID  `gorm:"column:id"`
	Title            string     `gorm:"column:title"`
	OriginalTitle    string     `gorm:"column:original_title"`
	OriginalLanguage string     `gorm:"column:original_language"`
	MediaType        string     `gorm:"column:media_type"`
	CoverImageURL    string     `gorm:"column:cover_image_url"`
	Status           string     `gorm:"column:status"`
	Unit             string     `gorm:"column:unit"`
	Position         *float64   `gorm:"column:position"`
	Total            *float64   `gorm:"column:total"`
	StartedOn        *time.Time `gorm:"column:started_on"`
	CompletedOn      *time.Time `gorm:"column:completed_on"`
	FiledOn          *time.Time `gorm:"column:filed_on"`
	DateBasis        string     `gorm:"column:date_basis"`
	DatePrecision    string     `gorm:"column:date_precision"`
}

type CompletionBucket struct {
	Year  int `gorm:"column:year" json:"year"`
	Count int `gorm:"column:count" json:"count"`
}

type ScoreBucket struct {
	Score float64 `gorm:"column:score" json:"score"`
	Count int     `gorm:"column:count" json:"count"`
}

type TypeBucket struct {
	Type  string `gorm:"column:type" json:"type"`
	Count int    `gorm:"column:count" json:"count"`
}

type Totals struct {
	ItemCount             int     `json:"item_count"`
	CompletedCount        int     `json:"completed_count"`
	CurrentCompletedCount int     `json:"current_completed_count"`
	ThisYearCompleted     int     `json:"this_year_completed"`
	AverageRating         float64 `json:"average_rating"`
}

type Aggregates struct {
	Totals             Totals             `json:"totals"`
	CompletionsByYear  []CompletionBucket `json:"completions_by_year"`
	CompletionsByMonth []CompletionMonth  `json:"completions_by_month"`
	ScoreDistribution  []ScoreBucket      `json:"score_distribution"`
	TypeSplit          []TypeBucket       `json:"type_split"`
}

type PeriodFilters struct {
	From time.Time
	To   time.Time
}

type PeriodKindTotal struct {
	Kind           string
	EventCount     int
	CompletedCount int
}

type PeriodCompletedItem struct {
	ID          uuid.UUID
	Title       string
	MediaType   string
	CompletedAt time.Time
}

type PeriodReport struct {
	EventCount     int
	CompletedCount int
	RatedCount     int
	AverageRating  *float64
	ByKind         []PeriodKindTotal
	CompletedItems []PeriodCompletedItem
}

type MetricValue struct {
	CompletedAt time.Time
	MediaKind   string
	Source      string
}

type WorkDetail struct {
	ID               uuid.UUID  `gorm:"column:id"`
	WorkKind         string     `gorm:"column:work_kind"`
	PrimaryTitle     string     `gorm:"column:primary_title"`
	OriginalTitle    string     `gorm:"column:original_title"`
	OriginalLanguage string     `gorm:"column:original_language"`
	FirstReleaseDate *time.Time `gorm:"column:first_release_date"`
	Description      string     `gorm:"column:description"`
}

type CreatorDetail struct {
	ID   uuid.UUID `gorm:"column:id"`
	Name string    `gorm:"column:name"`
	Role string    `gorm:"column:role"`
}

type RelationDetail struct {
	ID            uuid.UUID `gorm:"column:id"`
	RelationType  string    `gorm:"column:relation_type"`
	Direction     string    `gorm:"column:direction"`
	RelatedItemID uuid.UUID `gorm:"column:related_item_id"`
	RelatedTitle  string    `gorm:"column:related_title"`
	RelatedType   string    `gorm:"column:related_type"`
	CoverImageURL string    `gorm:"column:cover_image_url"`
}

type EventDetail struct {
	ID              uuid.UUID `gorm:"column:id"`
	EventType       string    `gorm:"column:event_type"`
	EventAt         time.Time `gorm:"column:event_at"`
	Unit            string    `gorm:"column:unit"`
	Position        *float64  `gorm:"column:position"`
	Total           *float64  `gorm:"column:total"`
	ProgressPercent *float64  `gorm:"column:progress_percent"`
	Rating          *float64  `gorm:"column:rating"`
	RatingScale     *float64  `gorm:"column:rating_scale"`
	Note            string    `gorm:"column:note"`
}

type ProgressDetail struct {
	Status               string     `gorm:"column:status"`
	SourceKind           string     `gorm:"column:source_kind"`
	Unit                 string     `gorm:"column:unit"`
	Position             *float64   `gorm:"column:position"`
	Total                *float64   `gorm:"column:total"`
	ProgressPercent      *float64   `gorm:"column:progress_percent"`
	StartedOnValue       *time.Time `gorm:"column:started_on_value"`
	StartedOnPrecision   string     `gorm:"column:started_on_precision"`
	LastUpdateAt         *time.Time `gorm:"column:last_update_at"`
	CompletedOnValue     *time.Time `gorm:"column:completed_on_value"`
	CompletedOnPrecision string     `gorm:"column:completed_on_precision"`
	PlayCount            int        `gorm:"column:play_count"`
	ReadingTimeSeconds   *int       `gorm:"column:reading_time_seconds"`
}

type Detail struct {
	Item         Item
	Work         WorkDetail
	Progress     *ProgressDetail
	ExternalRefs []ExternalRefDetail
	Creators     []CreatorDetail
	Relations    []RelationDetail
	Events       []EventDetail
	Updates      []Change
}

type ExternalRefDetail struct {
	Provider    string
	ExternalID  string
	ExternalURL string
	MatchedBy   string
	Confidence  *float64
}

type Event struct {
	ID              uuid.UUID `gorm:"column:id"`
	MediaItemID     uuid.UUID `gorm:"column:media_item_id"`
	Title           string    `gorm:"column:title"`
	OriginalTitle   string    `gorm:"column:original_title"`
	CoverImageURL   string    `gorm:"column:cover_image_url"`
	EventType       string    `gorm:"column:event_type"`
	OccurredAt      time.Time `gorm:"column:occurred_at"`
	Unit            string    `gorm:"column:unit"`
	Position        *float64  `gorm:"column:position"`
	Total           *float64  `gorm:"column:total"`
	ProgressPercent *float64  `gorm:"column:progress_percent"`
	Rating          *float64  `gorm:"column:rating"`
	RatingScale     *float64  `gorm:"column:rating_scale"`
	Note            string    `gorm:"column:note"`
}

type EventListFilters struct {
	From   *time.Time
	To     *time.Time
	Limit  int
	Cursor *Cursor
}

type EventPage struct {
	Items      []Event
	NextCursor *Cursor
	HasMore    bool
}

type CreateEventInput struct {
	MediaItemID     uuid.UUID
	EventType       string
	EventAt         time.Time
	SourceKind      string
	SourceEventID   string
	Unit            string
	Position        *float64
	Total           *float64
	ProgressPercent *float64
	Rating          *float64
	RatingScale     *float64
	Note            string
}

var (
	ErrEventConflict         = errors.New("media event idempotency key conflicts with existing event")
	ErrEventAtRequired       = errors.New("event_at is required")
	ErrInvalidEventType      = errors.New("invalid event_type")
	ErrSourceEventIDRequired = errors.New("source_event_id is required")
	ErrMediaItemNotFound     = errors.New("media item not found")
)

type Change struct {
	ID                   uuid.UUID
	MediaItemID          uuid.UUID
	Title                string
	OriginalTitle        string
	CoverImageURL        string
	SourceKind           string
	ChangeKind           string
	TimeBasis            string
	ObservedAt           time.Time
	EffectiveAt          *time.Time
	EffectiveOnValue     *time.Time
	EffectiveOnPrecision string
	ProviderRecordedAt   *time.Time
	SourceEventID        string
	RawFileID            *uuid.UUID
	Status               string
	Unit                 string
	Position             *float64
	Total                *float64
	ProgressPercent      *float64
	Rating               *float64
	RatingScale          *float64
	Note                 string
	RepeatCount          int
}

type ChangeListFilters struct {
	From        *time.Time
	To          *time.Time
	Limit       int
	Cursor      *Cursor
	MediaItemID *uuid.UUID
}

type ChangePage struct {
	Items      []Change
	NextCursor *Cursor
	HasMore    bool
}
