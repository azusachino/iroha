import type {
  ActivitySummary,
  ActivitySummaryBucket,
  ActivitySummaryTotals,
  Lap,
  RouteFeature,
  RouteFeatureCollection,
  RouteFeatureProperties,
  RoutePoint,
  SamplingPoint,
} from "./activity";

// The public export is a privacy-trimmed projection of the canonical activity
// record. Keeping its wire shape here prevents the static site from inventing
// a second frontend-only contract.
export interface PublicActivity {
  id: string;
  sport_type: string;
  title: string;
  started_at: string;
  ended_at?: string;
  timezone: string;
  distance_m?: number;
  duration_s?: number;
  moving_time_s?: number;
  elevation_gain_m?: number;
  avg_hr?: number;
  max_hr?: number;
  avg_pace_s_per_km?: number;
}

export interface PublicActivityDetail {
  activity: PublicActivity & { source_kind: string };
  route: RoutePoint[];
  samplings: SamplingPoint[];
  laps: Lap[];
}

export type PublicActivityDetailRoutePoint = RoutePoint;
export type PublicActivityDetailSampling = SamplingPoint;
export type PublicActivityDetailLap = Lap;

export type PublicSummary = ActivitySummary;
export type PublicSummaryTotals = ActivitySummaryTotals;
export type PublicSummaryBucket = ActivitySummaryBucket;

export type PublicRouteFeatureProperties = RouteFeatureProperties;
export type PublicRouteFeature = RouteFeature;
export type PublicRouteFeatureCollection = RouteFeatureCollection;

export interface PublicMeta {
  generated_at: string;
  routes_included?: boolean;
  activity_count?: number;
  /**
   * Every year the archive can browse, newest first, with that year's public
   * record count per part. It is how the archive offers a year without
   * fetching the year's part first: there is no "every year" request.
   */
  years?: PublicMetaYear[];
  /**
   * How many public records each family holds with no usable date. It is a
   * separate object, never a row in `years`: an undated record belongs to no
   * calendar year, so it can neither name one nor be offered as one.
   */
  undated?: PublicMetaUndated;
  /**
   * Score histograms per media family, keyed by year (`"2026"`) or `"all"`.
   * Each array holds 10 counts; index `i` counts titles whose normalised score
   * falls in `(i, i+1]` on a 0–10 scale. Optional: a server from before the
   * field existed omits it, and a chart must show a note, not an error.
   */
  score_buckets?: Record<string, Record<string, number[]>>;
  /** Titles with no score, in the same family and year/`"all"` keys. */
  score_unrated?: Record<string, Record<string, number>>;
}

export interface PublicMetaUndated {
  books: number;
  anime: number;
  games: number;
  manga: number;
}

export interface PublicMetaYear {
  year: number;
  activities: number;
  books: number;
  anime: number;
  games: number;
  manga: number;
}
