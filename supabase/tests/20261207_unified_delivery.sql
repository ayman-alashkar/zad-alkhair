-- الختمات بالحساب، الخطوة ٤ (٢٠٢٦١٢٠٧): طريق التسليم الموحّد، والتذكير بساعة كل عضو.
do $$
declare
  ut constant uuid := '00000000-0000-4000-8000-0000000000c1';  -- حساب بتيليغرام
  up constant uuid := '00000000-0000-4000-8000-0000000000c2';  -- حساب اختار إشعارات التطبيق
  un constant uuid := '00000000-0000-4000-8000-0000000000c3';  -- حساب بلا قناة
  k uuid; r json; z text; hh int; mm int; got json;
begin
  insert into auth.users (id) values (ut), (up), (un);
  insert into auth.identities (user_id, provider, provider_id, identity_data)
    values (ut, 'custom:zad-telegram', '555001', '{}'), (up, 'custom:zad-telegram', '555002', '{}');
  insert into private.profiles (user_id, first_name, family_name, birth_date, gender, nationality, phone, notify_via, time_zone) values
    (ut, 'تيم', 'أ', '1990-01-01', 'm', 'SY', '+963944000301', 'auto', 'Asia/Tokyo'),
    (up, 'بشر', 'ب', '1990-01-01', 'm', 'SY', '+963944000302', 'push', 'America/New_York'),
    (un, 'نور', 'ج', '1990-01-01', 'f', 'SY', '+963944000303', 'auto', null);
  insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) values (up, 'https://push.example/p', 'k', 'a');

  -- الختمة: تذكيرها الآن بتوقيت طوكيو (حساب تيم)
  z := 'Asia/Tokyo';
  hh := extract(hour from now() at time zone z); mm := extract(minute from now() at time zone z);
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code, reminder_hour, reminder_minute)
    values ('TD01', 'ختمة التسليم', current_date + 30, 'old', 'x', hh, mm) returning id into k;
  insert into public.members (khatmah_id, mid, name, tg_chat_id, user_id) values
    (k, 'old', 'قديم', 777003, null),      -- عضو قديم بلا حساب
    (k, 'tim', 'تيم أ', 555001, ut),        -- حساب بتيليغرام
    (k, 'bsh', 'بشر ب', 555002, up),        -- له تيليغرام، لكنه اختار إشعارات التطبيق
    (k, 'nur', 'نور ج', null, un),          -- لا قناة
    (k, 'mgd', 'اسم يديره المشرف', null, null);
  insert into public.juz (khatmah_id, number, owner_id, status) values
    (k, 1, 'old', 'taken'), (k, 2, 'tim', 'taken'), (k, 3, 'bsh', 'taken'), (k, 4, 'nur', 'taken'), (k, 5, 'mgd', 'taken');

  -- الطريق
  if private.member_route(k, 'old')::text <> '{"chat": 777003, "channel": "telegram"}' then raise exception 'FAIL: legacy route %', private.member_route(k, 'old'); end if;
  if private.member_route(k, 'tim')->>'chat' <> '555001' then raise exception 'FAIL: account telegram route'; end if;
  if private.member_route(k, 'bsh')->>'channel' <> 'push' or private.member_route(k, 'bsh')->>'user_id' <> up::text then raise exception 'FAIL: chosen push route'; end if;
  if private.member_route(k, 'nur') is not null or private.member_route(k, 'mgd') is not null then raise exception 'FAIL: route without a channel'; end if;

  -- التذكير بتوقيت طوكيو: يصل تيم وحده (القديم بتوقيت التطبيق، وبشر بتوقيت نيويورك)
  r := public.reminders_due('Asia/Damascus');
  if json_array_length(r) <> 1 or r->0->>'name' <> 'تيم أ' or r->0->>'channel' <> 'telegram' or (r->0->>'chatId')::bigint <> 555001 then
    raise exception 'FAIL: Tokyo reminder %', r;
  end if;
  if (r->0->>'daysLeft')::int not between 29 and 31 then raise exception 'FAIL: daysLeft %', r->0->>'daysLeft'; end if;
  if (select reference from public.notification_deliveries where recipient = 'tim' and kind = 'reminder') <> (now() at time zone z)::date::text then
    raise exception 'FAIL: reminder dated by the member''s own day';
  end if;
  if json_array_length(public.reminders_due('Asia/Damascus')) <> 0 then raise exception 'FAIL: reminder claimed twice'; end if;

  -- القديم بتوقيت التطبيق: نجعل توقيت التطبيق طوكيو
  r := public.reminders_due('Asia/Tokyo');
  if json_array_length(r) <> 1 or r->0->>'name' <> 'قديم' or (r->0->>'chatId')::bigint <> 777003 then raise exception 'FAIL: legacy reminder %', r; end if;

  -- بشر بتوقيت نيويورك: إشعارات التطبيق
  update private.profiles set time_zone = 'Asia/Tokyo' where user_id = up;
  r := public.reminders_due('Asia/Damascus');
  if json_array_length(r) <> 1 or r->0->>'channel' <> 'push' or r->0->>'userId' <> up::text or r->0->>'chatId' is not null then
    raise exception 'FAIL: push reminder %', r;
  end if;
  -- ومن لا قناة له لا يدخل الطابور أصلًا
  update private.profiles set time_zone = 'Asia/Tokyo' where user_id = un;
  perform public.reminders_due('Asia/Damascus');
  if exists (select 1 from public.notification_deliveries where recipient in ('nur', 'mgd')) then raise exception 'FAIL: queued without a channel'; end if;

  -- شكر إتمام الجزء لمن اختار إشعارات التطبيق
  update public.juz set status = 'done', done_at = now() where khatmah_id = k and number = 3;
  got := public.chat_for_done('TD01', 'bsh', 3);
  if got->>'channel' <> 'push' or got->>'userId' <> up::text or got->>'deliveryId' is null then raise exception 'FAIL: done_part route %', got; end if;
  perform public.notification_finish((got->>'deliveryId')::uuid, true);

  -- اكتمال الختمة: كل عضو له قناة، بقناته
  insert into public.juz (khatmah_id, number, status, done_at) select k, n, 'done', now() from generate_series(6, 30) n;
  update public.juz set status = 'done', done_at = now() where khatmah_id = k and number in (1, 2, 4);
  update public.juz set status = 'done', done_at = now() where khatmah_id = k and number = 5;  -- آخر جزء: تكتمل الختمة
  if (select count(*) || ':' || count(*) filter (where channel = 'push') from public.notification_deliveries where kind = 'done_khatmah') <> '3:1' then
    raise exception 'FAIL: completion fan-out %', (select json_agg(json_build_object('r', recipient, 'c', channel)) from public.notification_deliveries where kind = 'done_khatmah');
  end if;
  got := public.claim_completion_notifications();
  if json_array_length(got) <> 3 or not exists (select 1 from json_array_elements(got) e where e->>'channel' = 'push' and e->>'userId' = up::text) then
    raise exception 'FAIL: claimed completions %', got;
  end if;

  -- القيود: صف تيليغرام بلا محادثة، أو إشعارات بلا حساب، لا يدخل
  begin
    alter table public.notification_deliveries disable trigger notification_deliveries_route;
    insert into public.notification_deliveries (khatmah_id, round_no, kind, recipient, reference, channel) values (k, 1, 'reminder', 'mgd', 'x', 'push');
    raise exception 'FAIL: push row without an account';
  exception when check_violation then
    alter table public.notification_deliveries enable trigger notification_deliveries_route;
  end;

  if has_function_privilege('anon', 'public.reminders_due(text)', 'execute')
     or has_function_privilege('authenticated', 'public.reminders_due(text)', 'execute')
     or not has_function_privilege('service_role', 'public.reminders_due(text)', 'execute')
     or has_function_privilege('authenticated', 'private.member_route(uuid, text)', 'execute') then
    raise exception 'FAIL: privileges';
  end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
