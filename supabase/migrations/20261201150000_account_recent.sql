-- مزامنة «آخر الزيارات» في فهرس القارئ (قرار أيمن، ١ ديسمبر): مفتاح جديد في قائمة المزامنة.
alter table private.account_data drop constraint account_data_key;
alter table private.account_data add constraint account_data_key check (key in (
  'reading.position', 'reading.juz-progress', 'reading.recent',
  'bookmarks.pages', 'bookmarks.ayahs',
  'hafiz.words',
  'listen.favorites', 'listen.last',
  'prefs.reader', 'prefs.prayer'));
