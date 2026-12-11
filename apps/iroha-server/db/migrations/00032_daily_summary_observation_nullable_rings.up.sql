-- A ring metric a source omits is not a measured zero. Health Auto Export
-- sends no point for a metric with no samples that day, so its observation of
-- that day carries no value for that metric; NOT NULL forced the importer to
-- write 0, and a restore from that observation then zeroed a value a full
-- export had written. NULL now means "the source omitted this metric" and
-- restoreSelectedDailySummary keeps the canonical value for it. Existing rows
-- keep their 0: a stored 0 cannot be told apart from an omitted metric after
-- the fact, so this migration rewrites no evidence. tb_daily_summaries stays
-- NOT NULL — a canonical ring value is always a number.
alter table tb_daily_summary_observations
  alter column move_kcal drop not null,
  alter column exercise_min drop not null,
  alter column stand_hours drop not null;
