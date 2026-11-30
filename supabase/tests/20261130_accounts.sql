-- اختبارات ترحيل الحساب العام (٢٠٢٦١١٣٠). تُشغَّل داخل معاملة تُلغى في آخرها.
do $$
declare
  r json; t1 text; t2 text; tg text; at1 timestamptz; at2 timestamptz; n int;
begin
  -- هوية جديدة دون اسم وكنية: يُطلبان، ولا يُنشأ حساب
  r := public.account_start_session('google', 'sub-test-1', '', 'العلي', 'device-a');
  if (r->>'ok')::boolean or not coalesce((r->>'need_name')::boolean, false) then raise exception 'FAIL: account created without a first name: %', r; end if;
  if exists (select 1 from private.account_identities where subject = 'sub-test-1') then raise exception 'FAIL: identity stored without an account'; end if;
  r := public.account_start_session('github', 'x', 'أحمد', 'العلي', 'device-a');
  if (r->>'ok')::boolean then raise exception 'FAIL: unknown provider accepted'; end if;

  -- إنشاء الحساب: الفراغ يُقصّ، والرمز ٦٤ محرفًا، والقاعدة تحفظ بصمته لا الرمز
  r := public.account_start_session('google', 'sub-test-1', '  أحمد  ', 'العلي', 'device-a');
  if not (r->>'ok')::boolean or not (r->>'new')::boolean then raise exception 'FAIL: create %', r; end if;
  t1 := r->>'token';
  if length(t1) <> 64 then raise exception 'FAIL: token length %', length(t1); end if;
  if exists (select 1 from private.account_sessions where token_hash = t1) then raise exception 'FAIL: raw token stored'; end if;
  r := public.account_me(t1);
  if r->>'first_name' <> 'أحمد' or r->>'family_name' <> 'العلي' or (r->'providers')::text <> '["google"]' then raise exception 'FAIL: me %', r; end if;

  -- الهوية نفسها على جهاز آخر: الحساب نفسه، جلسة جديدة، والاسم لا يُطلب
  r := public.account_start_session('google', 'sub-test-1', null, null, 'device-b');
  if not (r->>'ok')::boolean or (r->>'new')::boolean then raise exception 'FAIL: second device %', r; end if;
  t2 := r->>'token';
  if t2 = t1 then raise exception 'FAIL: same token twice'; end if;
  if (select count(*) from private.accounts a join private.account_identities i on i.account_id = a.id where i.subject = 'sub-test-1') <> 1 then
    raise exception 'FAIL: second account for the same identity';
  end if;

  -- رمز مجهول أو قصير
  if public.account_me(repeat('0', 64)) is not null then raise exception 'FAIL: unknown token accepted'; end if;
  if public.account_me('short') is not null then raise exception 'FAIL: short token accepted'; end if;
  if public.account_pull(repeat('0', 64)) is not null then raise exception 'FAIL: pull with unknown token'; end if;

  -- الاسم: الجديد يُحفظ، والفارغ والطويل يُرفضان
  if not public.account_set_name(t1, 'أحمد', 'العلي الحسني') then raise exception 'FAIL: rename refused'; end if;
  if public.account_set_name(t1, 'أحمد', '   ') then raise exception 'FAIL: blank family name accepted'; end if;
  if public.account_set_name(t1, repeat('ا', 41), 'العلي') then raise exception 'FAIL: 41-char name accepted'; end if;
  if public.account_me(t2)->>'family_name' <> 'العلي الحسني' then raise exception 'FAIL: rename not seen on the other device'; end if;

  -- الدفع والسحب: مفتاح جديد، ثم يراه الجهاز الآخر
  r := public.account_push(t1, '[{"key":"bookmarks.pages","value":[3,50],"base":null}]');
  if not (r->>'ok')::boolean or (r->'items'->0->>'conflict') is not null then raise exception 'FAIL: first push %', r; end if;
  at1 := (r->'items'->0->>'updated_at')::timestamptz;
  r := public.account_pull(t2, null);
  if (r->'items'->0->>'key') <> 'bookmarks.pages' or (r->'items'->0->'value')::text <> '[3, 50]' then raise exception 'FAIL: pull %', r; end if;

  -- تعارض: الجهاز الآخر يدفع على أساس قديم، فيعود بقيمة الخادم ولا يكتب
  r := public.account_push(t2, '[{"key":"bookmarks.pages","value":[7],"base":null}]');
  if not coalesce((r->'items'->0->>'conflict')::boolean, false) or (r->'items'->0->'value')::text <> '[3, 50]' then raise exception 'FAIL: conflict not reported %', r; end if;
  if (select value::text from private.account_data d join private.account_identities i on i.account_id = d.account_id
       where i.subject = 'sub-test-1' and d.key = 'bookmarks.pages') <> '[3, 50]' then raise exception 'FAIL: conflicting push overwrote'; end if;
  -- بعد الدمج يدفع على أساس ما رآه: يُكتب
  r := public.account_push(t2, json_build_array(json_build_object('key', 'bookmarks.pages', 'value', '[3,7,50]'::json, 'base', at1))::jsonb);
  if not (r->>'ok')::boolean or (r->'items'->0->>'conflict') is not null then raise exception 'FAIL: merged push %', r; end if;
  at2 := (r->'items'->0->>'updated_at')::timestamptz;
  if at2 <= at1 then raise exception 'FAIL: updated_at did not advance'; end if;

  -- السحب منذ وقت: ما تغيّر بعده فقط (مع تداخل دقيقتين)
  r := public.account_pull(t1, now() + interval '1 hour');
  if json_array_length(r->'items') <> 0 then raise exception 'FAIL: pull since the future returned items'; end if;
  r := public.account_pull(t1, now() - interval '1 minute');
  if json_array_length(r->'items') <> 1 then raise exception 'FAIL: overlap window missed the item'; end if;

  -- مفتاح خارج القائمة أو قيمة كبيرة: الطلب كله يُرفض ولا يُكتب منه شيء
  r := public.account_push(t1, '[{"key":"prefs.reader","value":{"theme":"dark"},"base":null},{"key":"device.id","value":1,"base":null}]');
  if (r->>'ok')::boolean then raise exception 'FAIL: unknown key accepted %', r; end if;
  if exists (select 1 from private.account_data where key = 'prefs.reader') then raise exception 'FAIL: half a rejected push was written'; end if;
  r := public.account_push(t1, json_build_array(json_build_object('key', 'hafiz.words', 'value', repeat('x', 530000), 'base', null))::jsonb);
  if (r->>'ok')::boolean then raise exception 'FAIL: oversized value accepted'; end if;
  r := public.account_push(t1, '[]');
  if (r->>'ok')::boolean then raise exception 'FAIL: empty push accepted'; end if;
  r := public.account_push(t1, '[{"key":"prefs.prayer","value":{"city":"ناها"},"base":"not a date"}]');
  if (r->>'ok')::boolean then raise exception 'FAIL: bad base accepted'; end if;

  -- تيليغرام: حساب منفصل بمعرّف المحادثة
  r := public.account_start_session('telegram', '123456789', 'سارة', 'الأحمد', 'device-c');
  tg := r->>'token';
  if not (r->>'ok')::boolean or public.account_me(tg)->>'first_name' <> 'سارة' then raise exception 'FAIL: telegram account %', r; end if;

  -- الخروج من هذا الجهاز: الآخر يبقى
  if not public.account_sign_out(t1) then raise exception 'FAIL: sign out'; end if;
  if public.account_me(t1) is not null then raise exception 'FAIL: signed-out token still works'; end if;
  if public.account_me(t2) is null then raise exception 'FAIL: other device signed out too'; end if;
  -- من كل الأجهزة
  r := public.account_start_session('google', 'sub-test-1', null, null, 'device-a');
  t1 := r->>'token';
  if not public.account_sign_out(t2, true) then raise exception 'FAIL: sign out everywhere'; end if;
  if public.account_me(t1) is not null or public.account_me(t2) is not null then raise exception 'FAIL: a session survived sign-out everywhere'; end if;

  -- الحذف: الحساب وهوياته وجلساته وبياناته
  r := public.account_start_session('google', 'sub-test-1', null, null, 'device-a');
  t1 := r->>'token';
  if not public.account_delete(t1) then raise exception 'FAIL: delete'; end if;
  select count(*) into n from private.account_identities where subject = 'sub-test-1';
  if n <> 0 then raise exception 'FAIL: identity left after delete'; end if;
  if exists (select 1 from private.account_data d where not exists (select 1 from private.accounts a where a.id = d.account_id)) then
    raise exception 'FAIL: data left after delete';
  end if;
  if public.account_me(tg) is null then raise exception 'FAIL: deleting one account touched another'; end if;

  -- الصلاحيات: المتصفح لا يُنشئ جلسة ولا يقرأ الجداول
  if has_function_privilege('anon', 'public.account_start_session(text,text,text,text,text)', 'execute') then raise exception 'FAIL: anon can start sessions'; end if;
  if not has_function_privilege('anon', 'public.account_push(text,jsonb)', 'execute') then raise exception 'FAIL: anon cannot push'; end if;
  if has_function_privilege('anon', 'private.account_from_token(text)', 'execute') then raise exception 'FAIL: anon can resolve tokens'; end if;
  if has_table_privilege('anon', 'private.account_data', 'select') or has_table_privilege('anon', 'private.account_sessions', 'select') then
    raise exception 'FAIL: anon can read account tables';
  end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
