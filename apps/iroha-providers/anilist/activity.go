// AniList list activities mapped onto consumption events and media state.
package anilist

import (
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
)

// activityConsumptionEvent derives a consumption event from one AniList list
// activity so watching and reading show up in the Today page, media feeds and
// report aggregates instead of only in library state history. A completion
// becomes a completed event; an activity that advanced an episode, chapter or
// volume count becomes a progressed event keyed to the activity id. Statuses
// that mark no consumption (paused, dropped, planning) stay state-only, and a
// progress activity without a parsable number emits nothing.
func activityConsumptionEvent(activity listActivity, media observations.Media, position *float64, unit string, effectiveAt time.Time) *observations.MediaEvent {
	status := strings.ToLower(strings.TrimSpace(activity.Status))
	if status == "paused" || status == "dropped" || status == "planning" {
		return nil
	}
	if status != "completed" && position == nil {
		return nil
	}
	event := &observations.MediaEvent{
		EventType:     observations.MediaEventProgressed,
		EventAt:       effectiveAt,
		SourceEventID: "activity:" + strconv.Itoa(activity.ID),
		Unit:          unit,
		Position:      position,
		Total:         activityTotal(activity.Media, unit),
	}
	if status == "completed" {
		event.EventType = observations.MediaEventCompleted
	}
	return event
}

func mapActivityMedia(media mediaNode) observations.Media {
	mediaType, itemRole := mapMediaType(media.Type, media.Format)
	title := firstNonEmpty(media.Title.English, media.Title.Romaji, media.Title.Native)
	return observations.Media{
		Provider:       ProviderID,
		ExternalID:     strconv.Itoa(media.ID),
		MediaType:      mediaType,
		ItemRole:       itemRole,
		Title:          title,
		WorkExternalID: strconv.Itoa(media.ID),
		WorkKind:       "series",
		WorkTitle:      title,
		EpisodeCount:   media.Episodes,
		ChapterCount:   media.Chapters,
		CoverImageURL:  media.CoverImage.Large,
		Titles:         mapTitles(media.Title),
		ExternalRefs:   mapExternalRefs(media),
	}
}

var (
	activityNumberPattern = regexp.MustCompile(`[0-9]+(?:\.[0-9]+)?`)
	activityUnitPattern   = regexp.MustCompile(`(?i)\b(chapters?|episodes?|volumes?)\b`)
)

func parseActivityProgress(progress, mediaType string) (*float64, string) {
	unit := "episodes"
	if mediaType == "manga" || mediaType == "light_novel" || mediaType == "one_shot" {
		unit = "chapters"
	}
	if match := activityUnitPattern.FindString(progress); match != "" {
		switch strings.ToLower(match[:1]) {
		case "c":
			unit = "chapters"
		case "v":
			unit = "volumes"
		}
	}
	numbers := activityNumberPattern.FindAllString(progress, -1)
	if len(numbers) == 0 {
		return nil, unit
	}
	value, err := strconv.ParseFloat(numbers[len(numbers)-1], 64)
	if err != nil {
		return nil, unit
	}
	return &value, unit
}

func activityTotal(media mediaNode, unit string) *float64 {
	var value *int
	switch unit {
	case "chapters":
		value = media.Chapters
	case "episodes":
		value = media.Episodes
	case "volumes":
		value = media.Volumes
	}
	if value == nil {
		return nil
	}
	result := float64(*value)
	return &result
}

func mapActivityStatus(status string) string {
	value := strings.ToLower(strings.TrimSpace(status))
	switch value {
	case "completed":
		return "completed"
	case "dropped", "abandoned":
		return "abandoned"
	case "paused":
		return "in_progress"
	case "read", "watched", "listened", "started", "re-watched", "rewatched":
		return "in_progress"
	}
	if strings.Contains(value, "read") || strings.Contains(value, "watch") || strings.Contains(value, "listen") {
		return "in_progress"
	}
	return "unknown"
}

// scoreFormatScale converts AniList's per-user scoreFormat into the numeric
// rating scale, so a stored score (e.g. 8.5) is not ambiguous between a /10
// and a /100 scale.
func scoreFormatScale(format string) *float64 {
	var scale float64
	switch format {
	case "POINT_100":
		scale = 100
	case "POINT_10", "POINT_10_DECIMAL":
		scale = 10
	case "POINT_5":
		scale = 5
	case "POINT_3":
		scale = 3
	default:
		return nil
	}
	return &scale
}
