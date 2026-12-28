package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestReadCacheTTLFollowsThePeriod(t *testing.T) {
	// 00:30 on 1 March in Tokyo, still 28 February in UTC: the reader's own
	// midnight closes a day, not the server's.
	now := time.Date(2026, time.February, 28, 15, 30, 0, 0, time.UTC)
	interceptor := NewReadCacheInterceptor(nil, nil, "Asia/Tokyo", func() time.Time { return now })
	for query, want := range map[string]time.Duration{
		"date=2026-03-01":               readCacheTTL,       // today
		"date=2026-02-28":               closedReadCacheTTL, // yesterday
		"date=2026-02-28&timezone=UTC":  readCacheTTL,       // still today in UTC
		"date=2026-03":                  readCacheTTL,       // this month
		"date=2026-02":                  closedReadCacheTTL, // last month
		"date=2026":                     readCacheTTL,       // this year
		"date=2025":                     closedReadCacheTTL, // a previous year
		"from=2026-02-01&to=2026-03-01": closedReadCacheTTL, // ends before today
		"from=2026-02-01&to=2026-03-02": readCacheTTL,       // includes today
		"scope=lifetime":                readCacheTTL,
		"":                              readCacheTTL,
		"date=nonsense":                 readCacheTTL,
	} {
		r := httptest.NewRequest(http.MethodGet, "/api/v1/daily?"+query, nil)
		if got := interceptor.TTL(r); got != want {
			t.Errorf("TTL(%q) = %v, want %v", query, got, want)
		}
	}
}
