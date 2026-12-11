-- Reverting restores NOT NULL, so every observation claims a measured zero
-- again: an omitted metric becomes 0 before the constraint comes back.
update tb_daily_summary_observations
  set move_kcal = coalesce(move_kcal, 0),
      exercise_min = coalesce(exercise_min, 0),
      stand_hours = coalesce(stand_hours, 0)
  where move_kcal is null or exercise_min is null or stand_hours is null;

alter table tb_daily_summary_observations
  alter column move_kcal set not null,
  alter column exercise_min set not null,
  alter column stand_hours set not null;
