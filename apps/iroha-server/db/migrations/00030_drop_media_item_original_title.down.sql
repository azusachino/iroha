-- Re-added empty: the dropped values were the display title, not evidence, and
-- the work projection owns the real answer.
alter table tb_media_items
  add column if not exists original_title text not null default '';
