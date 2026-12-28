package httpapi

import (
	"context"
	"fmt"
	"time"

	"github.com/azusachino/iroha/apps/iroha-server/pkg/publicexport"
)

// publicWarmInterval is how often the public projections are checked. A check
// of a current projection is one revision read; only a changed or expired one
// is rebuilt, so this bounds how long an import leaves the archive cold.
const publicWarmInterval = 5 * time.Minute

// KeepPublicWarm rebuilds stale public projections in the background until ctx
// ends, so the rebuild after a restart or an import is not paid by a visitor.
func (s *Server) KeepPublicWarm(ctx context.Context) {
	ticker := time.NewTicker(publicWarmInterval)
	defer ticker.Stop()
	for {
		if err := s.warmPublic(ctx); err != nil && ctx.Err() == nil {
			s.deps.Logger.Warn("warm public projections", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// warmPublic brings every year the archive offers up to date, newest first.
func (s *Server) warmPublic(ctx context.Context) error {
	loc, err := time.LoadLocation(s.deps.Config.Server.Timezone)
	if err != nil {
		return fmt.Errorf("load server timezone: %w", err)
	}
	years, err := s.publicYearIndex(loc)
	if err != nil {
		return err
	}
	for _, year := range years {
		if err := ctx.Err(); err != nil {
			return err
		}
		scope := publicexport.Scope{Year: year.Year}
		if _, err := s.publicSnapshot(ctx, scope, loc); err != nil {
			return fmt.Errorf("warm public year %d: %w", year.Year, err)
		}
		if _, err := s.publicMediaSnapshot(ctx, scope, loc); err != nil {
			return fmt.Errorf("warm public media year %d: %w", year.Year, err)
		}
	}
	return nil
}
