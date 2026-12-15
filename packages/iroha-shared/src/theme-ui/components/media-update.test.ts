import { describe, expect, it } from "vitest";
import type { MediaChange } from "../../domain/media";
import {
  mediaUpdateBasisLabel,
  mediaUpdateDateLabel,
  mediaUpdateLabel,
} from "./media-update";

function update(overrides: Partial<MediaChange> = {}): MediaChange {
  return {
    id: "u-1",
    media_id: "m-1",
    title: "Nia Liston: The Merciless Maiden",
    source_kind: "anilist",
    change_kind: "progress",
    time_basis: "provider_recorded",
    observed_at: "2026-12-16T12:00:00Z",
    repeat_count: 1,
    ...overrides,
  };
}

describe("media update labels", () => {
  it("names the change kind, falling through to Library updated", () => {
    expect(mediaUpdateLabel(update())).toBe("Library updated");
    expect(mediaUpdateLabel(update({ change_kind: "provider_activity" }))).toBe(
      "Activity recorded",
    );
    expect(mediaUpdateLabel(update({ progress_percent: 40 }))).toBe(
      "Reading progress",
    );
    expect(mediaUpdateLabel(update({ status: "finished" }))).toBe(
      "Status · finished",
    );
  });

  it("joins the recorded progress through the shared summary helper", () => {
    expect(
      mediaUpdateLabel(update({ position: 3, total: 12, unit: "episodes" })),
    ).toBe("Reading progress · 3/12 episodes");
  });

  it("words the time basis", () => {
    expect(mediaUpdateBasisLabel(update())).toBe("provider recorded");
    expect(mediaUpdateBasisLabel(update({ time_basis: "provider_activity" }))).toBe(
      "Provider activity",
    );
    expect(mediaUpdateBasisLabel(update({ time_basis: "source_date" }))).toBe(
      "Source date",
    );
  });

  it("dates the update to its explicit day, else its timestamp", () => {
    expect(mediaUpdateDateLabel(update())).toBe("—");
    expect(
      mediaUpdateDateLabel(update({ effective_on: "2026-12-01" })),
    ).toBe("2026-12-01");
    expect(
      mediaUpdateDateLabel(
        update({ effective_at: "2026-12-16T12:00:00Z" }),
      ),
    ).toBe("2026-12-16");
  });
});
