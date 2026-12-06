-- الختمات بالحساب، الخطوة ٣ (٢٠٢٦١٢٠٧): اشتراكات إشعارات التطبيق، واختيار القناة، والتوقيت،
-- ونتيجة الإرسال، واسم العضو المختار في ختمة، والصلاحيات.
do $$
declare
  u1 constant uuid := '00000000-0000-4000-8000-0000000000b1';
  u2 constant uuid := '00000000-0000-4000-8000-0000000000b2';
  k uuid; c json; t json; sid uuid;
begin
  insert into auth.users (id) values (u1), (u2);
  insert into private.profiles (user_id, first_name, family_name, birth_date, gender, nationality, phone)
    values (u1, 'أم', 'يحيى', '1980-01-01', 'f', 'SY', '+963944000222');

  -- بلا جلسة: لا شيء
  perform set_config('request.jwt.claims', '', true);
  if public.push_subscribe('https://push.example/x', repeat('k', 87), repeat('a', 22)) then raise exception 'FAIL: subscribe without a session'; end if;
  if public.my_channel() is not null then raise exception 'FAIL: channel without a session'; end if;

  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u1)::text, true);
  c := public.my_channel();
  if c->>'channel' is not null or (c->>'devices')::int <> 0 or c->>'notify_via' <> 'auto' then raise exception 'FAIL: empty channel %', c; end if;

  -- اشتراك صحيح، وآخر مرفوض
  if not public.push_subscribe('https://push.example/x', repeat('k', 87), repeat('a', 22), 'Android') then raise exception 'FAIL: subscribe'; end if;
  begin
    perform public.push_subscribe('http://insecure.example/x', repeat('k', 87), repeat('a', 22));
    raise exception 'FAIL: insecure endpoint accepted';
  exception when invalid_parameter_value then null;
  end;
  c := public.my_channel();
  if c->>'channel' <> 'push' or (c->>'devices')::int <> 1 then raise exception 'FAIL: push channel %', c; end if;

  -- الاشتراك نفسه مرة ثانية لا يكرّره، ويصفّر فشله
  update private.push_subscriptions set failures = 3 where endpoint = 'https://push.example/x';
  perform public.push_subscribe('https://push.example/x', repeat('k', 87), repeat('a', 22));
  if (select count(*) || ':' || max(failures) from private.push_subscriptions) <> '1:0' then raise exception 'FAIL: resubscribe'; end if;

  -- عشرة أجهزة على الأكثر
  for i in 1..11 loop
    perform public.push_subscribe('https://push.example/d' || i, repeat('k', 87), repeat('a', 22));
  end loop;
  if (select count(*) from private.push_subscriptions where user_id = u1) <> 10 then raise exception 'FAIL: device cap'; end if;

  -- الجهاز نفسه يدخله حساب آخر: يصير اشتراكه للداخل
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u2)::text, true);
  perform public.push_subscribe('https://push.example/d11', repeat('k', 87), repeat('a', 22));
  if (select user_id from private.push_subscriptions where endpoint = 'https://push.example/d11') <> u2 then raise exception 'FAIL: device not moved to the new account'; end if;
  if public.push_unsubscribe('https://push.example/d10') then raise exception 'FAIL: removed another account''s device'; end if;
  if not public.push_unsubscribe('https://push.example/d11') then raise exception 'FAIL: unsubscribe'; end if;
  -- بلا ملف شخصي: لا اختيار قناة ولا توقيت
  if public.account_notify_via('push') then raise exception 'FAIL: channel choice without a profile'; end if;

  -- اختيار القناة والتوقيت
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u1)::text, true);
  if public.account_notify_via('email') then raise exception 'FAIL: unknown channel accepted'; end if;
  if not public.account_notify_via('push') then raise exception 'FAIL: channel choice'; end if;
  if (select notify_via from private.profiles where user_id = u1) <> 'push' then raise exception 'FAIL: channel choice saved'; end if;
  if public.account_time_zone('Mars/Olympus') then raise exception 'FAIL: unknown time zone accepted'; end if;
  if not public.account_time_zone('Asia/Damascus') then raise exception 'FAIL: time zone'; end if;
  if (select time_zone from private.profiles where user_id = u1) <> 'Asia/Damascus' then raise exception 'FAIL: time zone saved'; end if;

  -- للخادم: الأجهزة ونتيجة الإرسال
  perform set_config('request.jwt.claims', '', true);
  t := public.push_targets(u1);
  if json_array_length(t) <> 10 or t->0->>'endpoint' is null or t->0->>'p256dh' is null then raise exception 'FAIL: targets %', t; end if;
  sid := (t->0->>'id')::uuid;
  perform public.push_result(sid, false);
  perform public.push_result(sid, false);
  if (select failures from private.push_subscriptions where id = sid) <> 2 then raise exception 'FAIL: failure count'; end if;
  perform public.push_result(sid, true);
  if (select failures from private.push_subscriptions where id = sid) <> 0
     or (select last_ok_at from private.push_subscriptions where id = sid) is null then raise exception 'FAIL: success'; end if;
  perform public.push_result(sid, false, true);
  if exists (select 1 from private.push_subscriptions where id = sid) then raise exception 'FAIL: expired subscription kept'; end if;
  update private.push_subscriptions set failures = 5 where user_id = u1;
  if json_array_length(public.push_targets(u1)) <> 0 then raise exception 'FAIL: failing devices targeted'; end if;

  -- اسم مختار في ختمة لا يمسّه تعديل الحساب
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code) values ('TB01', 'ختمة', current_date + 30, 'o', 'x') returning id into k;
  insert into public.members (khatmah_id, mid, name, user_id, name_custom) values (k, 'a', 'أم يحيى الحلبية', u1, true), (k, 'b', 'أم يحيى', null, false);
  update private.profiles set family_name = 'محمد' where user_id = u1;
  if (select name from public.members where khatmah_id = k and mid = 'a') <> 'أم يحيى الحلبية' then raise exception 'FAIL: custom name changed'; end if;
  update public.members set name_custom = false where khatmah_id = k and mid = 'a';
  update private.profiles set family_name = 'يحيى' where user_id = u1;
  if (select name from public.members where khatmah_id = k and mid = 'a') <> 'أم يحيى' then raise exception 'FAIL: account name not followed'; end if;

  -- الصلاحيات
  if has_function_privilege('anon', 'public.push_subscribe(text, text, text, text)', 'execute')
     or has_function_privilege('anon', 'public.my_channel()', 'execute')
     or has_function_privilege('authenticated', 'public.push_targets(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.push_result(uuid, boolean, boolean)', 'execute')
     or not has_function_privilege('service_role', 'public.push_targets(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.account_time_zone(text)', 'execute') then
    raise exception 'FAIL: privileges';
  end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
