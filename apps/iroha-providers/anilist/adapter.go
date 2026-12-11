package anilist

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	coreimports "github.com/azusachino/iroha/apps/iroha-core/imports"
	"github.com/azusachino/iroha/apps/iroha-core/observations"
	provider "github.com/azusachino/iroha/apps/iroha-core/provider/v1"
)

const (
	ProviderID         = "anilist"
	SourceKind         = coreimports.KindAniList
	ActivitySourceKind = coreimports.KindAniListActivity
	AdapterVersion     = "anilist-2026-07-1"
)

type Adapter struct{}

func NewAdapter() Adapter { return Adapter{} }

func (Adapter) Descriptor() provider.Descriptor {
	return provider.Descriptor{
		ID:             ProviderID,
		DisplayName:    "AniList",
		AdapterVersion: AdapterVersion,
		SourceKinds:    []string{SourceKind, ActivitySourceKind},
		Domains:        []provider.Domain{provider.DomainMedia},
		Capabilities: []provider.Capability{
			provider.CapabilityMediaLibrary,
			provider.CapabilityMediaProgress,
			provider.CapabilityMediaRating,
			provider.CapabilityMediaActivity,
		},
	}
}

func (Adapter) ImportMedia(ctx context.Context, source provider.Source, _ provider.ImportOptions) ([]observations.Media, error) {
	reader, err := source.Open(ctx)
	if err != nil {
		return nil, &provider.Error{Kind: provider.ErrorInvalidSource, Provider: ProviderID, SourceKind: source.Kind, Op: "open_snapshot", Err: err}
	}
	defer func() { _ = reader.Close() }()
	body, err := io.ReadAll(reader)
	if err != nil {
		return nil, &provider.Error{Kind: provider.ErrorInvalidSource, Provider: ProviderID, SourceKind: source.Kind, Op: "read_snapshot", Err: err}
	}
	return ParseSnapshot(body)
}

func ParseSnapshot(body []byte) ([]observations.Media, error) {
	var response graphQLResponse
	if err := json.Unmarshal(body, &response); err != nil {
		return nil, fmt.Errorf("decode anilist snapshot: %w", err)
	}
	if len(response.Errors) > 0 {
		return nil, fmt.Errorf("anilist graphql error: %s", response.Errors[0].Message)
	}
	if response.Data.MediaListCollection == nil {
		return nil, nil
	}
	var scoreScale *float64
	if response.Data.User != nil {
		scoreScale = scoreFormatScale(response.Data.User.MediaListOptions.ScoreFormat)
	}
	entries := make([]observations.Media, 0)
	for _, list := range response.Data.MediaListCollection.Lists {
		for _, entry := range list.Entries {
			if entry.Media.ID == 0 {
				return nil, fmt.Errorf("anilist entry %d has no media id", entry.ID)
			}
			entries = append(entries, mapEntry(entry, scoreScale))
		}
	}
	return entries, nil
}

func (Adapter) ImportMediaHistory(ctx context.Context, source provider.Source, _ provider.ImportOptions) ([]observations.MediaHistory, error) {
	reader, err := source.Open(ctx)
	if err != nil {
		return nil, &provider.Error{Kind: provider.ErrorInvalidSource, Provider: ProviderID, SourceKind: source.Kind, Op: "open_activity_snapshot", Err: err}
	}
	defer func() { _ = reader.Close() }()
	body, err := io.ReadAll(reader)
	if err != nil {
		return nil, &provider.Error{Kind: provider.ErrorInvalidSource, Provider: ProviderID, SourceKind: source.Kind, Op: "read_activity_snapshot", Err: err}
	}
	var response activityGraphQLResponse
	if err := json.Unmarshal(body, &response); err != nil {
		return nil, fmt.Errorf("decode anilist activity snapshot: %w", err)
	}
	if len(response.Errors) > 0 {
		return nil, fmt.Errorf("anilist graphql error: %s", response.Errors[0].Message)
	}
	history := make([]observations.MediaHistory, 0, len(response.Data.Page.Activities))
	for _, activity := range response.Data.Page.Activities {
		if activity.ID == 0 || activity.CreatedAt == 0 || activity.Media.ID == 0 {
			continue
		}
		media := mapActivityMedia(activity.Media)
		position, unit := parseActivityProgress(activity.Progress, media.MediaType)
		note := strings.TrimSpace(strings.Join([]string{activity.Status, activity.Progress}, " "))
		effectiveAt := time.Unix(activity.CreatedAt, 0).UTC()
		if event := activityConsumptionEvent(activity, media, position, unit, effectiveAt); event != nil {
			media.Events = append(media.Events, *event)
		}
		history = append(history, observations.MediaHistory{
			Media: media,
			Updates: []observations.MediaStateUpdate{{
				SourceEventID: "activity:" + strconv.Itoa(activity.ID),
				EffectiveAt:   effectiveAt,
				Status:        mapActivityStatus(activity.Status),
				Unit:          unit,
				Position:      position,
				Total:         activityTotal(activity.Media, unit),
				Note:          note,
			}},
		})
	}
	return history, nil
}
