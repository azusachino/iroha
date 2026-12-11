package httpapi

import (
	"errors"
	"net/http"

	"github.com/azusachino/iroha/apps/iroha-runtime/cache"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
	"github.com/go-chi/chi/v5"
)

func (s *Server) handleListMedia(w http.ResponseWriter, r *http.Request) {
	filters, ok := parseMediaFilters(w, r)
	if !ok {
		return
	}
	page, err := s.deps.MediaService.List(filters)
	if err != nil {
		s.deps.Logger.Error("list media", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to list media")
		return
	}

	items := make([]mediaResponse, 0, len(page.Items))
	for _, row := range page.Items {
		items = append(items, toMediaResponse(row))
	}
	response := mediaListResponse{
		Items: items, HasMore: page.HasMore,
		StatusCounts: page.StatusCounts, ActiveCount: page.ActiveCount,
	}
	if page.NextCursor != nil {
		cursor := media.EncodeCursor(*page.NextCursor)
		response.NextCursor = &cursor
	}
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleMediaAggregates(w http.ResponseWriter, r *http.Request) {
	filters, ok := parseMediaFilters(w, r)
	if !ok {
		return
	}
	aggregates, err := s.deps.MediaService.AggregatesFiltered(s.clockNow().UTC(), filters)
	if err != nil {
		s.deps.Logger.Error("aggregate media", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to aggregate media")
		return
	}
	writeJSON(w, http.StatusOK, aggregates)
}

func (s *Server) handleListMediaEvents(w http.ResponseWriter, r *http.Request) {
	filters, ok := s.parseMediaEventFilters(w, r)
	if !ok {
		return
	}
	page, err := s.deps.MediaService.Events(filters)
	if err != nil {
		s.deps.Logger.Error("list media events", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to list media events")
		return
	}
	items := make([]mediaHomeEventResponse, 0, len(page.Items))
	for _, event := range page.Items {
		items = append(items, mediaHomeEventResponse{
			ID: mediaEventID(event.ID), MediaID: ids.Encode(ids.MediaPrefix, event.MediaItemID),
			Title: event.Title, OriginalTitle: event.OriginalTitle, CoverImageURL: mediaCoverURL(event.MediaItemID, event.CoverImageURL), EventType: event.EventType,
			OccurredAt: event.OccurredAt, Unit: event.Unit, Position: event.Position, Total: event.Total,
			ProgressPercent: event.ProgressPercent, Rating: normalizedRating(event.Rating, event.RatingScale),
		})
	}
	response := mediaEventListResponse{Items: items, HasMore: page.HasMore}
	if page.NextCursor != nil {
		cursor := media.EncodeCursor(*page.NextCursor)
		response.NextCursor = &cursor
	}
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleCreateMediaEvent(w http.ResponseWriter, r *http.Request) {
	if s.deps.MediaService == nil {
		writeError(w, http.StatusServiceUnavailable, "media service unavailable")
		return
	}
	var request mediaCreateEventRequest
	if err := decodeJSONBody(w, r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json body")
		return
	}
	mediaID, err := ids.Decode(ids.MediaPrefix, request.MediaID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid media id")
		return
	}
	event, err := s.deps.MediaService.CreateEvent(media.CreateEventInput{
		MediaItemID: mediaID, EventType: request.EventType, EventAt: request.EventAt,
		SourceKind: request.SourceKind, SourceEventID: request.IdempotencyKey,
		Unit: request.Unit, Position: request.Position, Total: request.Total,
		ProgressPercent: request.ProgressPercent, Rating: request.Rating,
		RatingScale: request.RatingScale, Note: request.Note,
	})
	if err != nil {
		switch err {
		case media.ErrMediaItemNotFound:
			writeError(w, http.StatusNotFound, err.Error())
		case media.ErrEventConflict:
			writeError(w, http.StatusConflict, err.Error())
		default:
			if errors.Is(err, media.ErrEventAtRequired) || errors.Is(err, media.ErrInvalidEventType) || errors.Is(err, media.ErrSourceEventIDRequired) {
				writeError(w, http.StatusBadRequest, err.Error())
				return
			}
			s.deps.Logger.Error("create media event", "error", err)
			writeError(w, http.StatusInternalServerError, "failed to create media event")
		}
		return
	}
	if s.deps.Cache != nil {
		if err := s.deps.Cache.InvalidateChange(r.Context(), cache.ChangeMedia); err != nil {
			s.deps.Logger.Error("invalidate caches after media event", "error", err)
		}
	}
	writeJSON(w, http.StatusOK, mediaEventResponse{
		ID: mediaEventID(event.ID), EventType: event.EventType, EventAt: event.OccurredAt,
		Unit: event.Unit, Position: event.Position, Total: event.Total,
		ProgressPercent: event.ProgressPercent, Rating: normalizedRating(event.Rating, event.RatingScale),
	})
}

func (s *Server) handleListMediaChanges(w http.ResponseWriter, r *http.Request) {
	filters, ok := s.parseMediaEventFilters(w, r)
	if !ok {
		return
	}
	page, err := s.deps.MediaService.Changes(media.ChangeListFilters{
		From: filters.From, To: filters.To, Limit: filters.Limit, Cursor: filters.Cursor,
	})
	if err != nil {
		s.deps.Logger.Error("list media changes", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to list media changes")
		return
	}
	response := mediaChangeListResponse{Items: make([]mediaChangeResponse, 0, len(page.Items)), HasMore: page.HasMore}
	for _, change := range page.Items {
		response.Items = append(response.Items, toMediaChangeResponse(change))
	}
	if page.NextCursor != nil {
		cursor := media.EncodeCursor(*page.NextCursor)
		response.NextCursor = &cursor
	}
	writeJSON(w, http.StatusOK, response)
}

func (s *Server) handleGetMedia(w http.ResponseWriter, r *http.Request) {
	id, err := ids.Decode(ids.MediaPrefix, chi.URLParam(r, "mediaId"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid media id")
		return
	}
	detail, found, err := s.deps.MediaService.Get(id)
	if err != nil {
		s.deps.Logger.Error("get media", "error", err)
		writeError(w, http.StatusInternalServerError, "failed to get media")
		return
	}
	if !found {
		writeError(w, http.StatusNotFound, "media not found")
		return
	}
	relations := make([]mediaRelationResponse, 0, len(detail.Relations))
	for _, relation := range detail.Relations {
		relations = append(relations, mediaRelationResponse{
			ID: ids.Encode(ids.MediaPrefix, relation.ID), RelationType: relation.RelationType,
			Direction: relation.Direction, RelatedItemID: ids.Encode(ids.MediaPrefix, relation.RelatedItemID),
			RelatedTitle: relation.RelatedTitle, RelatedType: relation.RelatedType,
			CoverImageURL: mediaCoverURL(relation.RelatedItemID, relation.CoverImageURL),
		})
	}
	events := make([]mediaEventResponse, 0, len(detail.Events))
	for _, event := range detail.Events {
		events = append(events, mediaEventResponse{
			ID: mediaEventID(event.ID), EventType: event.EventType, EventAt: event.EventAt,
			Unit: event.Unit, Position: event.Position, Total: event.Total,
			ProgressPercent: event.ProgressPercent, Rating: normalizedRating(event.Rating, event.RatingScale),
			Note: event.Note,
		})
	}
	creators := make([]mediaCreatorResponse, 0, len(detail.Creators))
	for _, creator := range detail.Creators {
		creators = append(creators, mediaCreatorResponse{
			ID: ids.Encode(ids.MediaPrefix, creator.ID), Name: creator.Name, Role: creator.Role,
		})
	}
	externalRefs := make([]mediaExternalRefResponse, 0, len(detail.ExternalRefs))
	for _, ref := range detail.ExternalRefs {
		externalRefs = append(externalRefs, mediaExternalRefResponse{
			Provider: ref.Provider, ExternalID: ref.ExternalID, ExternalURL: ref.ExternalURL,
			MatchedBy: ref.MatchedBy, Confidence: ref.Confidence,
		})
	}
	updates := make([]mediaChangeResponse, 0, len(detail.Updates))
	for _, change := range detail.Updates {
		updates = append(updates, toMediaChangeResponse(change))
	}
	var progress *mediaProgressResponse
	if detail.Progress != nil {
		progress = &mediaProgressResponse{
			Status: detail.Progress.Status, SourceKind: detail.Progress.SourceKind, Unit: detail.Progress.Unit,
			Position: detail.Progress.Position, Total: detail.Progress.Total,
			ProgressPercent:    detail.Progress.ProgressPercent,
			StartedOn:          partialDateString(detail.Progress.StartedOnValue, detail.Progress.StartedOnPrecision),
			LastUpdateAt:       detail.Progress.LastUpdateAt,
			CompletedOn:        partialDateString(detail.Progress.CompletedOnValue, detail.Progress.CompletedOnPrecision),
			PlayCount:          detail.Progress.PlayCount,
			ReadingTimeSeconds: detail.Progress.ReadingTimeSeconds,
		}
	}
	writeJSON(w, http.StatusOK, mediaDetailResponse{
		Item: toMediaResponse(detail.Item),
		Work: mediaWorkResponse{
			ID: ids.Encode(ids.MediaPrefix, detail.Work.ID), WorkKind: detail.Work.WorkKind,
			PrimaryTitle: detail.Work.PrimaryTitle, OriginalTitle: detail.Work.OriginalTitle,
			OriginalLanguage: detail.Work.OriginalLanguage, FirstReleaseDate: detail.Work.FirstReleaseDate,
			Description: detail.Work.Description,
		},
		Progress: progress, ExternalRefs: externalRefs, Creators: creators, Relations: relations,
		Events: events, Updates: updates,
	})
}
