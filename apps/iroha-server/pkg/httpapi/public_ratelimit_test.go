package httpapi

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// publicTestClient is one fixed caller, so every request in a test lands in the
// same per-client bucket.
const publicTestClient = "198.51.100.4:5000"

// probePublic drives the mounted public routes as one anonymous client and
// returns the recorder. Both paths below answer from the router before any
// database call (an unknown cover id is 404, a malformed year is 400), so the
// test measures what the limiter in front of each route does, not what the
// projection contains; the contract error body proves the route itself ran.
func probePublic(t *testing.T, handler http.Handler, path string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, path, nil)
	request.RemoteAddr = publicTestClient
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, request)
	return rec
}

// TestPublicCoversDoNotSpendThePartBudget proves the archive's cover route and
// its JSON parts carry separate per-client budgets. One media panel loads far
// more covers than the part budget allows, so a shared budget rejected covers
// with 429 while the parts still had room.
func TestPublicCoversDoNotSpendThePartBudget(t *testing.T) {
	handler := NewServer(Dependencies{Logger: slog.New(slog.DiscardHandler)})
	const cover = "/public/v1/media/media_unknown/cover"
	const part = "/public/v1/activities?year=nope"

	first := probePublic(t, handler, cover)
	if first.Code != http.StatusNotFound || !strings.Contains(first.Body.String(), "cover not found") {
		t.Fatalf("cover route = %d %q, want the cover handler's 404", first.Code, first.Body.String())
	}
	for i := 1; i < publicRateLimitPerMin+1; i++ {
		if code := probePublic(t, handler, cover).Code; code == http.StatusTooManyRequests {
			t.Fatalf("cover request %d beyond the part budget answered 429", i+1)
		}
	}
	for i := 0; i < publicRateLimitPerMin; i++ {
		rec := probePublic(t, handler, part)
		if rec.Code == http.StatusTooManyRequests {
			t.Fatalf("part request %d within the part budget answered 429", i+1)
		}
		if !strings.Contains(rec.Body.String(), "invalid_year") {
			t.Fatalf("part request %d = %d %q, want the part handler's 400", i+1, rec.Code, rec.Body.String())
		}
	}
	if rec := probePublic(t, handler, part); rec.Code != http.StatusTooManyRequests || !strings.Contains(rec.Body.String(), "rate_limited") {
		t.Fatalf("part request %d status = %d %q, want 429 rate_limited", publicRateLimitPerMin+1, rec.Code, rec.Body.String())
	}
}

// TestPublicCoversAreStillRateLimited proves the cover route keeps a budget of
// its own rather than being exempt from limiting.
func TestPublicCoversAreStillRateLimited(t *testing.T) {
	handler := NewServer(Dependencies{Logger: slog.New(slog.DiscardHandler)})
	const cover = "/public/v1/media/media_unknown/cover"

	for i := 0; i < publicCoverRateLimitPerMin; i++ {
		if code := probePublic(t, handler, cover).Code; code == http.StatusTooManyRequests {
			t.Fatalf("cover request %d within the cover budget answered 429", i+1)
		}
	}
	if rec := probePublic(t, handler, cover); rec.Code != http.StatusTooManyRequests || !strings.Contains(rec.Body.String(), "rate_limited") {
		t.Fatalf("cover request %d status = %d %q, want 429 rate_limited", publicCoverRateLimitPerMin+1, rec.Code, rec.Body.String())
	}
}
