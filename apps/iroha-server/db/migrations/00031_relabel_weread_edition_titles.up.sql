-- A WeRead title is the consumed Chinese edition, never the work's authored
-- title: the adapter emits localized for new claims, and this relabels the
-- claims it already stored so no reader can project an edition as an original.
update tb_media_titles
  set title_kind = 'localized'
  where provider = 'weread' and title_kind = 'original';
