package httpapi

import (
	"net/http"
	"strconv"
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/media"
)

func parseMediaFilters(w http.ResponseWriter, r *http.Request) (media.ListFilters, bool) {
	query := r.URL.Query()
	limit, ok := parsePageLimit(w, r)
	if !ok {
		return media.ListFilters{}, false
	}
	filters := media.ListFilters{
		Status:    query.Get("status"),
		MediaType: query.Get("media_type"),
		Family:    query.Get("family"),
		Limit:     limit,
	}
	if filters.Family != "" && !media.IsFamily(filters.Family) {
		writeError(w, http.StatusBadRequest, "invalid family")
		return media.ListFilters{}, false
	}
	if value := query.Get("completed_year"); value != "" {
		year, err := strconv.Atoi(value)
		if err != nil || year < 1 || year > 9999 {
			writeError(w, http.StatusBadRequest, "invalid completed_year")
			return media.ListFilters{}, false
		}
		filters.CompletedYear = &year
	}
	if value := query.Get("cursor"); value != "" {
		cursor, err := media.DecodeCursor(value)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid cursor")
			return media.ListFilters{}, false
		}
		filters.Cursor = &cursor
	}
	return filters, true
}

func parseMediaEventFilters(w http.ResponseWriter, r *http.Request) (media.EventListFilters, bool) {
	query := r.URL.Query()
	limit, ok := parsePageLimit(w, r)
	if !ok {
		return media.EventListFilters{}, false
	}
	filters := media.EventListFilters{Limit: limit}
	for key, destination := range map[string]**time.Time{"from": &filters.From, "to": &filters.To} {
		if value := query.Get(key); value != "" {
			parsed, err := time.Parse("2006-01-02", value)
			if err != nil {
				writeError(w, http.StatusBadRequest, "invalid "+key)
				return media.EventListFilters{}, false
			}
			*destination = &parsed
		}
	}
	if value := query.Get("cursor"); value != "" {
		cursor, err := media.DecodeCursor(value)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid cursor")
			return media.EventListFilters{}, false
		}
		filters.Cursor = &cursor
	}
	return filters, true
}
