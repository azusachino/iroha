// AniList GraphQL media nodes mapped onto observations.
package anilist

import (
	"strconv"
	"strings"
	"time"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
)

func mapEntry(entry mediaListEntry, scoreScale *float64) observations.Media {
	media := entry.Media
	primaryTitle := firstNonEmpty(media.Title.English, media.Title.Romaji, media.Title.Native)
	mediaType, itemRole := mapMediaType(media.Type, media.Format)
	unit := "episodes"
	position := entry.Progress
	if media.Type == "MANGA" || media.Type == "NOVEL" {
		unit = "chapters"
		position = entry.Progress
		if position == nil {
			position = entry.ProgressVolumes
			unit = "volumes"
		}
	}
	status, paused := mapStatus(entry.Status)
	score := normalizeScore(entry.Score)
	startedOn := entry.StartedAt.Partial()
	completedOn := entry.CompletedAt.Partial()
	releaseOn := media.StartDate.Partial()
	lastUpdateAt := unixTime(entry.UpdatedAt)

	result := observations.Media{
		Provider:         ProviderID,
		ExternalID:       strconv.Itoa(media.ID),
		MediaType:        mediaType,
		ItemRole:         itemRole,
		Title:            primaryTitle,
		WorkExternalID:   strconv.Itoa(media.ID),
		WorkKind:         "series",
		WorkTitle:        primaryTitle,
		ReleaseDate:      media.StartDate.Time(),
		ReleaseDateOn:    releaseOn,
		DurationSeconds:  nil,
		EpisodeCount:     media.Episodes,
		ChapterCount:     media.Chapters,
		CoverImageURL:    media.CoverImage.Large,
		Description:      strings.TrimSpace(media.Description),
		Status:           status,
		Progress:         position,
		Score:            score,
		StartedOn:        startedOn,
		CompletedOn:      completedOn,
		StateSourceID:    strconv.Itoa(entry.ID),
		StateNote:        entry.Notes,
		StateRatingScale: scoreScale,
		Titles:           mapTitles(media.Title),
		ExternalRefs:     mapExternalRefs(media),
		Relations:        mapRelations(media),
		ProgressState: &observations.MediaProgress{
			Status:             status,
			Unit:               unit,
			Position:           position,
			LastUpdateAt:       lastUpdateAt,
			StartedOn:          startedOn,
			CompletedOn:        completedOn,
			PlayCount:          entry.Repeat,
			HiddenFromContinue: false,
			Paused:             paused,
		},
	}
	// A MediaList row is current provider state, not a dated consumption
	// event. The entry ID, score, and note are retained by state history.
	return result
}

func normalizeScore(value *float64) *float64 {
	if value == nil || *value == 0 {
		return nil
	}
	return value
}

func mapMediaType(mediaType, format string) (string, string) {
	if mediaType == "MANGA" {
		switch format {
		case "NOVEL":
			return "light_novel", "book"
		case "ONE_SHOT":
			return "one_shot", "one_shot"
		default:
			return "manga", "series"
		}
	}
	switch format {
	case "MOVIE":
		return "movie", "movie"
	case "OVA":
		return "ova", "special"
	case "ONA":
		return "ona", "special"
	case "SPECIAL":
		return "special", "special"
	default:
		return "anime_season", "season"
	}
}

func mapStatus(status string) (string, bool) {
	switch status {
	case "CURRENT", "REPEATING":
		return "in_progress", false
	case "COMPLETED":
		return "completed", false
	case "PLANNING":
		return "planned", false
	case "DROPPED":
		return "abandoned", false
	case "PAUSED":
		return "in_progress", true
	default:
		return "unknown", false
	}
}

func mapTitles(title mediaTitle) []observations.MediaTitle {
	titles := make([]observations.MediaTitle, 0, 3)
	appendTitle := func(value, kind string, primary bool) {
		if value == "" {
			return
		}
		titles = append(titles, observations.MediaTitle{Title: value, TitleKind: kind, Provider: ProviderID, IsPrimary: primary})
	}
	primary := firstNonEmpty(title.English, title.Romaji, title.Native)
	appendTitle(title.Native, "original", title.Native == primary)
	appendTitle(title.Romaji, "romanized", title.Romaji == primary)
	appendTitle(title.English, "localized", title.English == primary)
	return titles
}

func mapExternalRefs(media mediaNode) []observations.MediaExternalRef {
	refs := []observations.MediaExternalRef{{Provider: ProviderID, ExternalID: strconv.Itoa(media.ID), MatchedBy: "provider_id"}}
	if media.IDMal != nil && *media.IDMal > 0 {
		refs = append(refs, observations.MediaExternalRef{Provider: "mal", ExternalID: strconv.Itoa(*media.IDMal), MatchedBy: "provider_id"})
	}
	return refs
}

func mapRelations(media mediaNode) []observations.MediaRelation {
	relations := make([]observations.MediaRelation, 0, len(media.Relations.Edges))
	for _, edge := range media.Relations.Edges {
		if edge.Node.ID == 0 {
			continue
		}
		relations = append(relations, observations.MediaRelation{
			FromType:       "item",
			FromExternalID: strconv.Itoa(media.ID),
			ToType:         "item",
			ToExternalID:   strconv.Itoa(edge.Node.ID),
			RelationType:   edge.RelationType,
			Provider:       ProviderID,
		})
	}
	return relations
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if value != "" {
			return value
		}
	}
	return ""
}

func unixTime(value int64) *time.Time {
	if value == 0 {
		return nil
	}
	result := time.Unix(value, 0).UTC()
	return &result
}
