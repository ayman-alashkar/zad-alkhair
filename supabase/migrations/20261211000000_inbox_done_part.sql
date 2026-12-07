-- «الإشعارات»: شكر إتمام الجزء (notify-done) يُحفظ أيضًا في الصفحة.
alter table private.notifications drop constraint notifications_kind;
alter table private.notifications add constraint notifications_kind
  check (kind in ('reminder', 'message', 'done_part', 'done_khatmah', 'new_round', 'ended', 'share'));
