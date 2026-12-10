update tb_media_titles
  set title_kind = 'original'
  where provider = 'weread' and title_kind = 'localized';
