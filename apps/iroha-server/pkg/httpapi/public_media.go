package httpapi

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	readcache "github.com/azusachino/iroha/apps/iroha-runtime/cache"
	"github.com/azusachino/iroha/apps/iroha-runtime/ids"
	"github.com/azusachino/iroha/apps/iroha-server/pkg/publicexport"
	"github.com/go-chi/chi/v5"
)

// publicMediaParts are the parts built together from one media snapshot.
var publicMediaParts = map[string]bool{"books": true, "anime": true, "games": true, "manga": true}

func encodePublicPart(value any) (publicRepresentation, error) {
	body, err := json.Marshal(value)
	if err != nil {
		return publicRepresentation{}, err
	}
	body = append(body, '\n')
	return publicRepresentation{body: body, etag: fmt.Sprintf("\"%x\"", sha256.Sum256(body))}, nil
}

// publicMediaSnapshot builds every validated media part for one scope in one
// pass, so the books, anime, games and manga parts share one revision check
// and one cache entry.
func (s *Server) publicMediaSnapshot(ctx context.Context, scope publicexport.Scope, loc *time.Location) (map[string]publicRepresentation, error) {
	cache := s.publicMediaCache
	cache.mu.Lock()
	defer cache.mu.Unlock()
	now := s.now()
	vector, err := s.readCacheRevisionVector(ctx, readcache.NamespaceMedia)
	if err != nil {
		return nil, err
	}
	revision := fmt.Sprint(vector)
	if entry, ok := cache.entries[scope.Key()]; ok && !entry.builtAt.IsZero() && now.Sub(entry.builtAt) < publicSnapshotTTL && revision == entry.revision {
		return entry.encoded, nil
	}
	mediaScope := scope.MediaScope(loc.String())
	books, err := publicexport.Books(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateBooks(books); err != nil {
		return nil, err
	}
	anime, err := publicexport.Anime(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateAnime(anime); err != nil {
		return nil, err
	}
	games, err := publicexport.Games(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateGames(games); err != nil {
		return nil, err
	}
	manga, err := publicexport.Manga(s.deps.MediaService, mediaScope)
	if err != nil {
		return nil, err
	}
	if err := publicexport.ValidateManga(manga); err != nil {
		return nil, err
	}
	encoded := make(map[string]publicRepresentation, len(publicMediaParts))
	for part, value := range map[string]any{"books": books, "anime": anime, "games": games, "manga": manga} {
		if encoded[part], err = encodePublicPart(value); err != nil {
			return nil, err
		}
	}
	if cache.entries == nil {
		cache.entries = make(map[string]publicCacheEntry)
	}
	cache.entries[scope.Key()] = publicCacheEntry{encoded: encoded, builtAt: now, revision: revision}
	return encoded, nil
}

// publicCoverCacheControl marks a public cover immutable: the URL carries the
// cover URL's hash, so a replaced cover is a new URL, never a stale one.
const publicCoverCacheControl = "public, max-age=31536000, immutable"

// handlePublicMediaCover serves one published item's cover. Anything the public
// export would not publish answers 404, so the route cannot confirm that an id
// exists outside the archive.
func (s *Server) handlePublicMediaCover(w http.ResponseWriter, r *http.Request) {
	id, err := ids.Decode(ids.MediaPrefix, chi.URLParam(r, "mediaId"))
	if err != nil {
		writeContractError(w, http.StatusNotFound, "not_found", "cover not found")
		return
	}
	coverURL, found, err := s.deps.MediaService.PublicCover(id)
	switch {
	case err != nil:
		s.deps.Logger.Error("lookup public cover", "error", err)
		writeContractError(w, http.StatusInternalServerError, "public_unavailable", "public data is unavailable")
	case !found:
		writeContractError(w, http.StatusNotFound, "not_found", "cover not found")
	default:
		s.serveCover(w, r, coverURL, publicCoverCacheControl)
	}
}
