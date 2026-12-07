-- «الإشعارات» (٢٠٢٦١٢١٢): الحذف لصاحب الإشعار وحده، واحدًا أو الكل.
do $$
declare
  ua constant uuid := '00000000-0000-4000-8000-0000000000e1';
  ub constant uuid := '00000000-0000-4000-8000-0000000000e2';
  a1 uuid; a2 uuid; b1 uuid;
begin
  insert into auth.users (id) values (ua), (ub);
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code) values ('DL01', 'ختمة الحذف', current_date + 9, 'a', 'x');
  a1 := public.inbox_add(ua, 'message', 'DL01', 't1', 'b', null);
  a2 := public.inbox_add(ua, 'message', 'DL01', 't2', 'b', null);
  b1 := public.inbox_add(ub, 'message', 'DL01', 't3', 'b', null);

  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ub)::text, true);
  perform public.inbox_delete(a1);
  if not exists (select 1 from private.notifications where id = a1) then raise exception 'FAIL: deleted another account''s notification'; end if;

  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ua)::text, true);
  if public.inbox_delete(a1) is distinct from 1 then raise exception 'FAIL: one deleted, one unread left'; end if;
  if exists (select 1 from private.notifications where id = a1) then raise exception 'FAIL: not deleted'; end if;
  if public.inbox_delete() is distinct from 0 then raise exception 'FAIL: delete all count'; end if;
  if exists (select 1 from private.notifications where user_id = ua) then raise exception 'FAIL: delete all'; end if;
  if not exists (select 1 from private.notifications where id = b1) then raise exception 'FAIL: delete all reached another account'; end if;

  perform set_config('request.jwt.claims', '{}', true);
  perform public.inbox_delete();
  if not exists (select 1 from private.notifications where id = b1) then raise exception 'FAIL: no session'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
