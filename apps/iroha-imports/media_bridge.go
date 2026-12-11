// Cross-provider media reference bridges.
package imports

import (
	"fmt"
	"sync/atomic"

	"github.com/azusachino/iroha/apps/iroha-core/observations"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	mediaMatchProviderID = "provider_id"
	mediaMatchBridge     = "bridge_ref"
	mediaMatchTitleYear  = "title_year"
	mediaMatchDecision   = "matching_decision"
	// titleYearToleranceDays widens the release-date match from "same
	// calendar year" to a symmetric window: different providers frequently
	// anchor a work's release date to different events (first chapter vs
	// first volume vs anime adaptation air date), so the same real work can
	// legitimately show up with release dates a year apart across providers.
	titleYearToleranceDays = 400

	// mediaTitleYearConfidence marks a title/date match as heuristic --
	// lower than the implicit 1.0 of an exact provider ref or bridge hit.
	mediaTitleYearConfidence = 0.7
)

// MediaRefBridge contains the two locally cached hops used by the media
// resolver: provider ref -> MAL, then MAL -> AniList. Keeping the cache behind
// this small interface makes refresh policy independent from persistence.
type MediaRefBridge interface {
	Lookup(provider, externalID string) (observations.MediaExternalRef, bool)
}

// StaticMediaRefBridge is populated by a cache refresh job or a test fixture.
// It deliberately returns only exact mappings; fuzzy matching never belongs
// in this bridge.
type StaticMediaRefBridge map[string]observations.MediaExternalRef

func (b StaticMediaRefBridge) Lookup(provider, externalID string) (observations.MediaExternalRef, bool) {
	ref, ok := b[provider+"/"+externalID]
	return ref, ok
}

// TwoHopMediaRefBridge makes the concrete Bangumi -> MAL -> AniList chain
// explicit. The maps are refreshed outside the importer and can be swapped
// atomically by the worker when a newer cache is available.
type TwoHopMediaRefBridge struct {
	BangumiToMAL map[string]string
	MALToAniList map[string]string
}

// mediaRefBridgeRow mirrors tb_media_ref_bridge (migration 00012).
type mediaRefBridgeRow struct {
	Hop      string
	SourceID string
	TargetID string
}

// LoadTwoHopMediaRefBridgeFromDB loads both hops from tb_media_ref_bridge in
// one query into an in-memory map, same shape as the old file-based loader --
// scripts/build_media_bridge.py populates that table instead of writing
// JSON files now. An empty or missing table degrades the same way an unset
// bridge always has: Lookup just returns not-found and resolution falls
// through to the title+year matching rule and may create a separate
// source-owned item.
func LoadTwoHopMediaRefBridgeFromDB(db *gorm.DB) (TwoHopMediaRefBridge, error) {
	bridge := TwoHopMediaRefBridge{
		BangumiToMAL: make(map[string]string),
		MALToAniList: make(map[string]string),
	}
	var rows []mediaRefBridgeRow
	if err := db.Table("tb_media_ref_bridge").
		Select("hop, source_id, target_id").
		Find(&rows).Error; err != nil {
		return TwoHopMediaRefBridge{}, fmt.Errorf("load media ref bridge: %w", err)
	}
	for _, row := range rows {
		switch row.Hop {
		case "bangumi_to_mal":
			bridge.BangumiToMAL[row.SourceID] = row.TargetID
		case "mal_to_anilist":
			bridge.MALToAniList[row.SourceID] = row.TargetID
		}
	}
	return bridge, nil
}

// ReloadableMediaRefBridge wraps a TwoHopMediaRefBridge behind an atomic
// pointer so a background refresh (see iroha-job's runMediaBridgeRefresh)
// can swap in freshly built rows without a process restart, while an
// in-flight import job's Lookup calls never observe a half-swapped bridge.
// scripts/build_media_bridge.py upserting new rows takes effect on this
// process's next Reload, not immediately -- there is still no push
// notification, just a periodic pull.
type ReloadableMediaRefBridge struct {
	current atomic.Pointer[TwoHopMediaRefBridge]
}

// NewReloadableMediaRefBridge performs the first load synchronously so
// startup fails fast on a real DB error instead of silently running with an
// empty bridge.
func NewReloadableMediaRefBridge(db *gorm.DB) (*ReloadableMediaRefBridge, error) {
	r := &ReloadableMediaRefBridge{}
	if err := r.Reload(db); err != nil {
		return nil, err
	}
	return r, nil
}

func (r *ReloadableMediaRefBridge) Reload(db *gorm.DB) error {
	bridge, err := LoadTwoHopMediaRefBridgeFromDB(db)
	if err != nil {
		return err
	}
	r.current.Store(&bridge)
	return nil
}

func (r *ReloadableMediaRefBridge) Lookup(provider, externalID string) (observations.MediaExternalRef, bool) {
	current := r.current.Load()
	if current == nil {
		return observations.MediaExternalRef{}, false
	}
	return current.Lookup(provider, externalID)
}

// UpsertMediaRefBridge writes one hop's source->target mapping into
// tb_media_ref_bridge, updating target_id/updated_at on conflict. Used by
// cmd/iroha-media-bridge-sync (the automated CronJob refresh) and available
// to any other caller that needs to write this table without duplicating
// its shape.
func UpsertMediaRefBridge(db *gorm.DB, hop string, mapping map[string]string) error {
	if len(mapping) == 0 {
		return nil
	}
	rows := make([]mediaRefBridgeRow, 0, len(mapping))
	for sourceID, targetID := range mapping {
		rows = append(rows, mediaRefBridgeRow{Hop: hop, SourceID: sourceID, TargetID: targetID})
	}
	return db.Table("tb_media_ref_bridge").
		Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "hop"}, {Name: "source_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"target_id", "updated_at"}),
		}).
		Create(&rows).Error
}

func (b TwoHopMediaRefBridge) Lookup(provider, externalID string) (observations.MediaExternalRef, bool) {
	if provider == "bangumi" {
		malID, ok := b.BangumiToMAL[externalID]
		if !ok {
			return observations.MediaExternalRef{}, false
		}
		anilistID, ok := b.MALToAniList[malID]
		if !ok {
			return observations.MediaExternalRef{Provider: "mal", ExternalID: malID, MatchedBy: mediaMatchBridge}, true
		}
		return observations.MediaExternalRef{Provider: "anilist", ExternalID: anilistID, MatchedBy: mediaMatchBridge}, true
	}
	if provider == "mal" {
		anilistID, ok := b.MALToAniList[externalID]
		if !ok {
			return observations.MediaExternalRef{}, false
		}
		return observations.MediaExternalRef{Provider: "anilist", ExternalID: anilistID, MatchedBy: mediaMatchBridge}, true
	}
	return observations.MediaExternalRef{}, false
}
