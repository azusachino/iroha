// The public snapshot is a privacy-trimmed projection of canonical activity
// data. Its wire types are shared with iroha-web in the package so the static
// adapter cannot silently fork the contract.
import type {
  PublicActivity,
  PublicMeta,
  PublicSummary,
} from "@iroha/shared/domain/public-activity";
export type {
  PublicActivity as Activity,
  PublicActivityDetail as ActivityDetail,
  PublicActivityDetailLap as ActivityDetailLap,
  PublicActivityDetailRoutePoint as ActivityDetailRoutePoint,
  PublicActivityDetailSampling as ActivityDetailSampling,
  PublicMeta as Meta,
  PublicRouteFeature as RouteFeature,
  PublicRouteFeatureCollection as RouteFeatureCollection,
  PublicRouteFeatureProperties as RouteFeatureProperties,
  PublicSummary as Summary,
  PublicSummaryBucket as SummaryBucket,
  PublicSummaryTotals as SummaryTotals,
} from "@iroha/shared/domain/public-activity";
export type { PublicBook as Book } from "@iroha/shared/domain/public-book";

// The showcase's first payload: what the showcase route's load hands the
// archive component, so the first paint can carry data instead of a spinner.
export interface ShowcaseInitialData {
  summary?: PublicSummary | null;
  activities?: PublicActivity[];
  meta?: PublicMeta;
  scope?: string;
  error?: string;
}
