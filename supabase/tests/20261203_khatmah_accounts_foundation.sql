-- الختمات بالحساب، الخطوة ١ (٢٠٢٦١٢٠٣): القناة، والالتحاق بالعضويات القديمة دون أن يضيع تقدّم،
-- واسم العضو من الحساب، والدمج حين يكون الشخص قد انضم بحسابه، والصلاحيات.
do $$
begin
  -- صورة Supabase في CI قد لا تحمل جدول الهويات (تنشئه خدمة Auth)؛ نسخة دنيا داخل المعاملة تكفي.
  if to_regclass('auth.identities') is null then
    execute 'create table auth.identities (id uuid primary key default gen_random_uuid(),
               user_id uuid not null references auth.users (id) on delete cascade,
               provider text not null, provider_id text not null, identity_data jsonb)';
  end if;
end $$;

do $$
declare
  u1 constant uuid := '00000000-0000-4000-8000-0000000000a1';
  u2 constant uuid := '00000000-0000-4000-8000-0000000000a2';
  k1 uuid; k2 uuid; r json; c jsonb; n integer;
begin
  insert into auth.users (id) values (u1), (u2);
  insert into auth.identities (user_id, provider, provider_id, identity_data)
    values (u1, 'custom:zad-telegram', '777001', '{"sub":"777001"}'),
           (u1, 'google', '1234567890', '{"sub":"1234567890"}');

  -- ختمتان قديمتان: الأولى ينظّمها صاحب المحادثة 777001، وفي الثانية هو عضو
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code)
    values ('TA01', 'ختمة أ', current_date + 30, 'org', 'x') returning id into k1;
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code)
    values ('TA02', 'ختمة ب', current_date + 30, 'other', 'x') returning id into k2;
  insert into public.members (khatmah_id, mid, name, tg_chat_id) values
    (k1, 'org', 'أبو سالم', 777001), (k1, 'm2', 'أم يحيى', null),
    (k2, 'other', 'المنظم', 888002), (k2, 'old', 'سالم', 777001);
  insert into public.juz (khatmah_id, number, owner_id, status, done_at) values
    (k1, 1, 'org', 'done', now()), (k1, 2, 'org', 'taken', null), (k2, 5, 'old', 'done', now());
  insert into public.reading_history (khatmah_id, round_no, member_id, juz_number) values
    (k1, 1, 'org', 1), (k2, 1, 'old', 5);

  -- القناة
  c := private.channel_of(u1);
  if c->>'channel' <> 'telegram' or (c->>'chat')::bigint <> 777001 then raise exception 'FAIL: telegram channel %', c; end if;
  if private.channel_of(u2) is not null then raise exception 'FAIL: channel without telegram or push'; end if;
  insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) values (u2, 'https://push.example/a', 'k', 'a');
  if private.channel_of(u2)->>'channel' <> 'push' then raise exception 'FAIL: push channel'; end if;
  update private.push_subscriptions set failures = 5 where user_id = u2;
  if private.channel_of(u2) is not null then raise exception 'FAIL: failing subscription counted'; end if;

  -- اختيار إشعارات التطبيق لمن له القناتان: لا يسري إلا إن كان له اشتراك
  insert into private.profiles (user_id, first_name, family_name, birth_date, gender, nationality, phone, notify_via)
    values (u1, 'سالم', 'العلي', '1990-01-01', 'm', 'SY', '+963944000111', 'push');
  if private.channel_of(u1)->>'channel' <> 'telegram' then raise exception 'FAIL: push chosen without a subscription'; end if;
  insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) values (u1, 'https://push.example/b', 'k', 'a');
  if private.channel_of(u1)->>'channel' <> 'push' then raise exception 'FAIL: chosen push ignored'; end if;
  update private.profiles set notify_via = 'auto' where user_id = u1;
  if private.channel_of(u1)->>'channel' <> 'telegram' then raise exception 'FAIL: auto prefers telegram'; end if;

  -- انضم بحسابه إلى الختمة الثانية قبل أن يلتحق (صف جديد له جزء مكتمل)
  insert into public.members (khatmah_id, mid, name, user_id) values (k2, 'acc', 'سالم العلي', u1);
  insert into public.juz (khatmah_id, number, owner_id, status, done_at) values (k2, 6, 'acc', 'done', now());
  insert into public.reading_history (khatmah_id, round_no, member_id, juz_number) values (k2, 1, 'acc', 6);

  -- الدخول: account_me يلحق بالعضويات القديمة
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u1)::text, true);
  r := public.account_me();
  if not (r->>'complete')::boolean then raise exception 'FAIL: account_me %', r; end if;
  if (select user_id from public.members where khatmah_id = k1 and mid = 'org') is distinct from u1 then raise exception 'FAIL: organizer row not adopted'; end if;
  if (select owner_id from public.khatmah where id = k1) is distinct from u1 then raise exception 'FAIL: owner not set'; end if;
  if (select owner_id from public.khatmah where id = k2) is not null then raise exception 'FAIL: owner set on a khatmah he does not organize'; end if;
  if (select name from public.members where khatmah_id = k1 and mid = 'org') <> 'سالم العلي' then raise exception 'FAIL: name not from the account'; end if;
  if (select user_id from public.members where khatmah_id = k1 and mid = 'm2') is not null then raise exception 'FAIL: unrelated member adopted'; end if;

  -- التقدّم لم يتغيّر في الأولى، وصار صفًّا واحدًا في الثانية يجمع ما كان في الصفين
  if (select count(*) from public.juz where khatmah_id = k1 and owner_id = 'org') <> 2
     or (select count(*) from public.reading_history where khatmah_id = k1 and member_id = 'org') <> 1 then
    raise exception 'FAIL: progress changed on adoption';
  end if;
  if exists (select 1 from public.members where khatmah_id = k2 and mid = 'acc') then raise exception 'FAIL: duplicate row kept'; end if;
  if (select user_id from public.members where khatmah_id = k2 and mid = 'old') is distinct from u1 then raise exception 'FAIL: old row not adopted after merge'; end if;
  if (select count(*) from public.juz where khatmah_id = k2 and owner_id = 'old') <> 2
     or (select count(*) from public.reading_history where khatmah_id = k2 and member_id = 'old') <> 2 then
    raise exception 'FAIL: progress lost in merge';
  end if;

  -- دخول ثانٍ لا يغيّر شيئًا
  if private.adopt_telegram(u1) <> 0 then raise exception 'FAIL: adoption not idempotent'; end if;

  -- تغيير الاسم في الحساب يغيّره في كل الختمات
  update private.profiles set first_name = 'أبو', family_name = 'سالم' where user_id = u1;
  if (select count(*) from public.members where user_id = u1 and name = 'أبو سالم') <> 2 then raise exception 'FAIL: name not synced'; end if;

  -- مالك ختمة لا يُحذف حسابه قبل نقلها؛ وحذف حساب عضو يبقي اسمه وتقدّمه
  begin
    delete from auth.users where id = u1;
    raise exception 'FAIL: owner account deleted';
  exception when foreign_key_violation then null;
  end;
  update public.members set user_id = u2 where khatmah_id = k1 and mid = 'm2';
  delete from auth.users where id = u2;
  if (select name from public.members where khatmah_id = k1 and mid = 'm2') <> 'أم يحيى'
     or (select user_id from public.members where khatmah_id = k1 and mid = 'm2') is not null then
    raise exception 'FAIL: member row after account deletion';
  end if;
  if exists (select 1 from private.push_subscriptions where user_id = u2) then raise exception 'FAIL: subscriptions kept after deletion'; end if;

  -- الصلاحيات: الدوال الخاصة للخادم وحده، والاشتراكات خلف RLS
  if has_function_privilege('anon', 'private.channel_of(uuid)', 'execute')
     or has_function_privilege('authenticated', 'private.adopt_telegram(uuid)', 'execute')
     or has_function_privilege('authenticated', 'private.merge_member_rows(uuid, text, text)', 'execute') then
    raise exception 'FAIL: private functions callable from the browser';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'private.push_subscriptions'::regclass) then raise exception 'FAIL: RLS off'; end if;
  if has_function_privilege('anon', 'public.account_me()', 'execute') then raise exception 'FAIL: anon can call account_me'; end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
