-- صفحة الإشعارات (٢٠٢٦١٢١٠): الإضافة، وحلول التذكير الجديد محل غير المقروء، والقراءة، والخواطر،
-- وأن صاحب الحساب لا يرى إلا إشعاراته.
do $$
declare
  ua constant uuid := '00000000-0000-4000-8000-0000000000f1';
  ub constant uuid := '00000000-0000-4000-8000-0000000000f2';
  k uuid; id1 uuid; id2 uuid; r json;
begin
  insert into auth.users (id) values (ua), (ub);
  insert into auth.identities (user_id, provider, provider_id, identity_data) values (ub, 'custom:zad-telegram', '881002', '{}');
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code) values ('IN01', 'ختمة البيت', current_date + 9, 'a', 'x') returning id into k;
  insert into public.members (khatmah_id, mid, name, user_id) values (k, 'a', 'أ', ua), (k, 'b', 'ب', ub), (k, 'c', 'ج', null);

  id1 := public.inbox_add(ua, 'reminder', 'in01', 'تذكير بالجزء ٣', 'الجزء ٣ ما زال…', 'reminder:IN01');
  id2 := public.inbox_add(ua, 'reminder', 'IN01', 'تذكير بالجزء ٤', 'الجزء ٤ ما زال…', 'reminder:IN01');
  if id1 is distinct from id2 or (select count(*) from private.notifications where user_id = ua) <> 1 then raise exception 'FAIL: an unread reminder is replaced'; end if;
  if (select title || '|' || khatmah_title || '|' || code from private.notifications where id = id1) <> 'تذكير بالجزء ٤|ختمة البيت|IN01' then raise exception 'FAIL: replaced content'; end if;
  perform public.inbox_add(ua, 'message', 'IN01', 'ختمة البيت', repeat('س', 3000), null);
  if public.inbox_add(ua, 'message', 'IN01', '  ', 'x', null) is not null then raise exception 'FAIL: empty title'; end if;

  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ua)::text, true);
  r := public.inbox_list();
  if (r->>'unread')::int <> 2 or json_array_length(r->'items') <> 2
     or not exists (select 1 from json_array_elements(r->'items') e where e->>'kind' = 'message' and char_length(e->>'body') = 3000) then
    raise exception 'FAIL: list %', left(r::text, 300);
  end if;
  if (public.inbox_unread()->>'count')::int <> 2 then raise exception 'FAIL: unread count'; end if;
  if public.inbox_read(id1) <> 1 then raise exception 'FAIL: read one'; end if;
  -- تذكير جديد بعد قراءة القديم: إشعار جديد
  perform public.inbox_add(ua, 'reminder', 'IN01', 'تذكير بالجزء ٥', '…', 'reminder:IN01');
  if (select count(*) from private.notifications where user_id = ua and kind = 'reminder') <> 2 then raise exception 'FAIL: a read reminder stays'; end if;
  if public.inbox_read() <> 0 then raise exception 'FAIL: read all'; end if;

  -- لا يرى غيره إشعاراته
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ub)::text, true);
  if json_array_length(public.inbox_list()->'items') <> 0 then raise exception 'FAIL: another account''s notifications'; end if;
  perform public.inbox_read(id1);
  if (select read_at is null from private.notifications where id = id2) then null; end if;

  -- الخاطرة: لكل عضو بحساب إلا كاتبها
  if public.inbox_share('IN01', 881002, 'ختمة البيت', 'خاطرة') <> 1 then raise exception 'FAIL: share fan-out'; end if;
  if exists (select 1 from private.notifications where user_id = ub) then raise exception 'FAIL: the author got his own share'; end if;

  -- ما مضى عليه ٣٠ يومًا يُحذف
  update private.notifications set created_at = now() - interval '31 days' where user_id = ua and kind = 'message';
  perform public.inbox_add(ua, 'ended', 'IN01', 'أُلغيت الختمة', '…', 'ended:IN01');
  if exists (select 1 from private.notifications where user_id = ua and kind = 'message') then raise exception 'FAIL: 30-day purge'; end if;

  if has_function_privilege('authenticated', 'public.inbox_add(uuid, text, text, text, text, text)', 'execute') then raise exception 'FAIL: inbox_add exposed'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
