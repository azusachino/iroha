import { sleepStageLabel } from "@iroha/shared/domain/sleep-stages";

import type { SleepSegment } from "$lib/api";

// One row of the page's stage-evidence table: a canonical interval placed in
// source order with its own duration, so the table and the totals read from
// one derivation.
export interface StageRow {
  number: number;
  stage: string;
  rawStage: string;
  startedAt: string;
  endedAt: string;
  duration: number;
}

export interface StageTotal {
  stage: string;
  duration: number;
  share: number;
}

export function segmentDuration(segment: SleepSegment): number {
  const seconds =
    (new Date(segment.ended_at).getTime() -
      new Date(segment.started_at).getTime()) /
    1000;
  return Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
}

export function stageRowsFor(segments: SleepSegment[]): StageRow[] {
  return segments.map((segment, index) => ({
    number: index + 1,
    stage: sleepStageLabel(segment.stage),
    rawStage: segment.stage,
    startedAt: segment.started_at,
    endedAt: segment.ended_at,
    duration: segmentDuration(segment),
  }));
}

export function observedSecondsFor(rows: StageRow[]): number {
  return rows.reduce((total, row) => total + row.duration, 0);
}

// Longest stage first, so the summary reads as the session's architecture.
export function stageTotalsFor(
  rows: StageRow[],
  observedSeconds: number,
): StageTotal[] {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.stage, (totals.get(row.stage) ?? 0) + row.duration);
  }
  return [...totals.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([stage, duration]) => ({
      stage,
      duration,
      share: observedSeconds > 0 ? (duration / observedSeconds) * 100 : 0,
    }));
}
