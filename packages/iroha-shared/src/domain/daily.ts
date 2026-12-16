// Where a day's ring goal came from. Apple ring goals are a persistent
// setting, so a day that recorded none of its own is read against the latest
// goal recorded before it (carried), or, when no goal was ever recorded, the
// ring's trailing 28-day median (baseline). Both are inferences and must be
// presented as such -- a baseline is not a goal.
export type RingGoalSource = "recorded" | "carried" | "baseline" | "none";

export interface DailyRing {
  move_kcal: number;
  // The day's effective goal: recorded that day, or the most recent goal
  // recorded before it. Zero when there is no goal at all.
  move_goal_kcal: number;
  move_goal_source: RingGoalSource;
  // The day a carried goal was recorded.
  move_goal_as_of?: string | null;
  // The trailing 28-day median, present only for a baseline day.
  move_baseline_kcal?: number | null;
  exercise_min: number;
  exercise_goal_min: number;
  exercise_goal_source: RingGoalSource;
  exercise_goal_as_of?: string | null;
  exercise_baseline_min?: number | null;
  stand_hours: number;
  stand_goal_hours: number;
  stand_goal_source: RingGoalSource;
  stand_goal_as_of?: string | null;
  stand_baseline_hours?: number | null;
}

export interface DailyRow {
  id: string;
  day: string;
  ring: DailyRing | null;
  steps?: number;
  distance_km?: number;
  flights?: number;
  resting_hr?: number;
  walking_hr_avg?: number;
  hrv_sdnn?: number;
  spo2_avg?: number;
  spo2_min?: number;
  respiratory_rate?: number;
  vo2max?: number;
  body_mass_kg?: number;
  source: string;
  first_raw_file_id: string;
  created_at: string;
  updated_at: string;
}

export interface ListDailyParams {
  // Canonical scalar calendar scope; the server resolves it into from/to.
  date?: string;
  // Canonical calendar range: from inclusive, to exclusive.
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

export type DailyDates = string[];

export interface DailyMetricAggregate {
  metric: string;
  value: number;
  unit: string;
  observed_days: number;
}

export interface DailyAggregateBucket {
  period: string;
  days: number;
  // Null means the period recorded no ring data at all (no summary rows), or
  // -- for move_closed_pct -- that no day in it carries a Move goal. A real
  // observed 0 is a number and must stay one.
  move_kcal_avg: number | null;
  exercise_min_avg: number | null;
  stand_hours_avg: number | null;
  move_closed_pct: number | null;
  metrics: DailyMetricAggregate[];
}

export interface DailyAggregates {
  granularity: "month" | "year";
  buckets: DailyAggregateBucket[];
}
