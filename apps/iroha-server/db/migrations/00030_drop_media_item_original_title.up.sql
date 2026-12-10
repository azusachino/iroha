-- An original title is a fact about the work, projected from title_kind =
-- 'original' claims onto tb_media_works. The item column held a copy of the
-- consumed edition's display title, so every reader had to choose between two
-- answers. The edition title stays in tb_media_items.title.
alter table tb_media_items
  drop column if exists original_title;
