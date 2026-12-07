-- الختمات بالحساب، الخطوة ٥: دوال الختمة بالحساب.
-- كل دالة تأخذ المستخدم من رمز الجلسة (private.account_uid())، والواجهة لا ترسل هوية أحد.
-- الأخطاء رموز ثابتة تترجمها الواجهة إلى عبارة بسيطة:
--   not_signed_in, no_profile, no_channel, not_found, not_member, not_owner, not_allowed,
--   invalid, taken, done, full, limit_day, limit_active, owner_stays, request_old
-- تعمل بجانب الدوال القديمة (برمز المشرف ومعرّف الجهاز) حتى تُحذف في الخطوة الأخيرة.

-- ---------------------------------------------------------------------------
-- أدوات داخلية
-- ---------------------------------------------------------------------------

-- معرّف عضو جديد. المعرّفات القديمة أسماء مطبَّعة، وهذا لا يشبهها فلا يتصادم معها.
create or replace function private.new_mid()
returns text
language sql
volatile
set search_path to ''
as $function$
  select '~' || substr(md5(gen_random_uuid()::text), 1, 15);
$function$;

-- رمز مشرف لا يعرفه أحد: الختمات الجديدة لا تُدار برمز، فلا تفتحها الدوال القديمة.
create or replace function private.sealed_organizer_code()
returns text
language sql
volatile
security definer
set search_path to ''
as $function$
  select private.hash_organizer_code(gen_random_uuid()::text || gen_random_uuid()::text);
$function$;

-- عضوية صاحب الجلسة النشطة في الختمة.
create or replace function private.my_membership(p_khatmah uuid, p_uid uuid)
returns public.members
language sql
stable
security definer
set search_path to ''
as $function$
  select m.* from public.members m
   where m.khatmah_id = p_khatmah and m.user_id = p_uid and m.left_at is null
   limit 1;
$function$;

-- تعليم الجزء مقروءًا أو إلغاؤه (منطق set_done نفسه، بعد التحقق من الصلاحية).
create or replace function private.juz_mark(p_khatmah uuid, p_num integer, p_done boolean)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  k public.khatmah%rowtype;
  j public.juz%rowtype;
begin
  select * into k from public.khatmah where id = p_khatmah;
  select * into j from public.juz where khatmah_id = p_khatmah and number = p_num;
  if p_done and j.status = 'done' then
    insert into public.reading_history (khatmah_id, round_no, member_id, juz_number, completed_at)
    values (k.id, k.round_no, j.owner_id, p_num, coalesce(j.done_at, now()))
    on conflict (khatmah_id, round_no, member_id, juz_number) do nothing;
    return json_build_object('ok', true, 'ownerId', j.owner_id);
  end if;
  if not p_done and j.status = 'taken' then
    delete from public.reading_history
     where khatmah_id = k.id and round_no = k.round_no and member_id = j.owner_id and juz_number = p_num;
    return json_build_object('ok', true, 'ownerId', j.owner_id);
  end if;
  update public.juz
     set status = case when p_done then 'done' else 'taken' end,
         done_at = case when p_done then now() else null end
   where khatmah_id = k.id and number = p_num;
  if p_done then
    insert into public.reading_history (khatmah_id, round_no, member_id, juz_number, completed_at)
    values (k.id, k.round_no, j.owner_id, p_num, now())
    on conflict (khatmah_id, round_no, member_id, juz_number) do update set completed_at = excluded.completed_at;
  else
    delete from public.reading_history
     where khatmah_id = k.id and round_no = k.round_no and member_id = j.owner_id and juz_number = p_num;
  end if;
  return json_build_object('ok', true, 'ownerId', j.owner_id);
end;
$function$;

-- بدء دورة جديدة وطابور إعلانها (منطق new_round_info نفسه، بعد التحقق من الصلاحية).
create or replace function private.start_round(p_khatmah uuid, p_end date, p_request text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  k public.khatmah%rowtype;
  request_round integer;
  cs json;
begin
  select * into k from public.khatmah where id = p_khatmah for update;

  select rr.round_no into request_round
    from public.round_requests rr
   where rr.khatmah_id = k.id and rr.request_key = left(p_request, 160);

  if request_round is null then
    update public.khatmah
       set end_date = p_end, round_no = round_no + 1
     where id = k.id
    returning * into k;
    update public.juz set owner_id = null, status = 'free', done_at = null
     where khatmah_id = k.id;
    insert into public.round_requests (khatmah_id, request_key, round_no)
    values (k.id, left(p_request, 160), k.round_no);
  elsif request_round <> k.round_no then
    return json_build_object('ok', false, 'error', 'request_old');
  end if;

  insert into public.notification_deliveries as existing (
    khatmah_id, round_no, kind, recipient, reference, chat_id
  )
  select k.id, k.round_no, 'new_round', m.mid, '', m.tg_chat_id
    from public.members m
   where m.khatmah_id = k.id and m.left_at is null and (m.tg_chat_id is not null or m.user_id is not null)
  on conflict (kind, khatmah_id, round_no, recipient, reference)
  do update set chat_id = excluded.chat_id, channel = excluded.channel, user_id = excluded.user_id
    where existing.status = 'pending';

  with claimed as (
    update public.notification_deliveries d
       set claimed_at = now(), attempts = attempts + 1
     where d.kind = 'new_round'
       and d.khatmah_id = k.id
       and d.round_no = k.round_no
       and d.status = 'pending'
       and (d.claimed_at is null or d.claimed_at < now() - interval '15 minutes')
    returning d.id, d.channel, d.chat_id, d.user_id, d.recipient
  )
  select coalesce(json_agg(json_build_object(
           'deliveryId', c.id, 'channel', c.channel, 'chatId', c.chat_id, 'userId', c.user_id, 'name', m.name
         )), '[]'::json)
    into cs
    from claimed c
    join public.members m on m.khatmah_id = k.id and m.mid = c.recipient;

  if json_array_length(cs) = 0 and exists (
    select 1 from public.notification_deliveries d
    where d.kind = 'new_round' and d.khatmah_id = k.id
      and d.round_no = k.round_no and d.status = 'pending'
  ) then
    return json_build_object('ok', false, 'retry', true);
  end if;

  return json_build_object(
    'ok', true, 'title', k.title, 'dedication', k.dedication,
    'endDate', k.end_date, 'roundNo', k.round_no, 'chats', cs
  );
end;
$function$;

-- طرق الأعضاء النشطين (أو عضو واحد) لرسالة المشرف أو لإبلاغهم بإنهاء الختمة.
create or replace function private.member_routes(p_khatmah uuid, p_mid text default null)
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(json_agg(json_build_object('channel', r.route->>'channel', 'chatId', (r.route->>'chat')::bigint,
           'userId', r.route->>'user_id', 'name', r.name)), '[]'::json)
    from (select m.name, private.member_route(p_khatmah, m.mid) as route
            from public.members m
           where m.khatmah_id = p_khatmah and m.left_at is null
             and (p_mid is null or m.mid = p_mid)) r
   where r.route is not null;
$function$;

-- يحذف الختمة ويعيد طرق أعضائها ليُبلَّغوا.
create or replace function private.end_khatmah(p_khatmah uuid)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_title text := (select k.title from public.khatmah k where k.id = p_khatmah);
  cs json := private.member_routes(p_khatmah);
begin
  delete from public.khatmah where id = p_khatmah;
  return json_build_object('ok', true, 'title', v_title, 'chats', cs);
end;
$function$;

create or replace function private.valid_end_date(p_end date)
returns boolean
language sql
stable
set search_path to ''
as $function$
  select p_end is not null and p_end >= current_date - 1 and p_end <= current_date + interval '3 years';
$function$;

-- ---------------------------------------------------------------------------
-- القراءة
-- ---------------------------------------------------------------------------

-- حالة الختمة لمن يفتح رابطها، داخلًا كان أو زائرًا. لا تعيد من الملف الشخصي إلا الاسم.
-- kind: account (عضو بحساب)، telegram (عضو قديم لم يدخل بحسابه بعد)، managed (اسم يديره المشرف).
-- quiet (للمشرف وحده): عضو لا يصله التذكير.
create or replace function public.khatmah_view(p_code text)
returns json
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  me public.members%rowtype;
  v_owner boolean;
begin
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return null; end if;
  if v_uid is not null then me := private.my_membership(k.id, v_uid); end if;
  v_owner := v_uid is not null and k.owner_id = v_uid;
  return json_build_object(
    'code', k.code,
    'title', k.title,
    'dedication', k.dedication,
    'endDate', k.end_date,
    'reminderHour', k.reminder_hour,
    'reminderMinute', k.reminder_minute,
    'roundNo', k.round_no,
    'accessType', k.access_type,
    'organizerId', k.organizer_id,
    'members', coalesce((select json_agg(json_build_object(
        'id', m.mid,
        'name', m.name,
        'kind', case when m.user_id is not null then 'account'
                     when m.tg_chat_id is not null then 'telegram'
                     else 'managed' end,
        'exempt', m.exempt,
        'quiet', case when v_owner then private.member_route(k.id, m.mid) is null and not m.exempt end)
        order by m.created_at)
      from public.members m
      where m.khatmah_id = k.id and m.left_at is null), '[]'::json),
    'juz', coalesce((select json_agg(json_build_object(
        'number', j.number, 'ownerId', j.owner_id, 'status', j.status)
        order by j.number) from public.juz j where j.khatmah_id = k.id), '[]'::json),
    'me', case when me.mid is null then null else json_build_object(
        'id', me.mid,
        'organizer', v_owner,
        'reminderHour', me.reminder_hour,
        'reminderMinute', me.reminder_minute,
        'exempt', me.exempt,
        'nameCustom', me.name_custom) end
  );
end;
$function$;

-- «ختماتي» من الخادم: كل عضوية نشطة لصاحب الجلسة، في أي جهاز.
create or replace function public.khatmah_mine()
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(json_agg(json_build_object(
      'code', k.code,
      'title', k.title,
      'endDate', k.end_date,
      'roundNo', k.round_no,
      'accessType', k.access_type,
      'organizer', k.owner_id = m.user_id,
      'doneCount', (select count(*) from public.juz j where j.khatmah_id = k.id and j.status = 'done'),
      'mine', coalesce((select json_agg(j.number order by j.number) from public.juz j
                         where j.khatmah_id = k.id and j.owner_id = m.mid and j.status = 'taken'), '[]'::json))
      order by m.created_at desc), '[]'::json)
    from public.members m
    join public.khatmah k on k.id = m.khatmah_id
   where m.user_id = private.account_uid() and m.left_at is null;
$function$;

-- سجل قراءة صاحب الجلسة في الختمة.
create or replace function public.khatmah_history(p_code text)
returns json
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  me public.members%rowtype;
  result json;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  me := private.my_membership(k.id, v_uid);
  if me.mid is null then return json_build_object('ok', false, 'error', 'not_member'); end if;
  select json_build_object(
    'ok', true,
    'readCount', count(*),
    'uniqueJuzCount', count(distinct h.juz_number),
    'roundCount', count(distinct h.round_no),
    'history', coalesce(json_agg(json_build_object(
      'roundNo', h.round_no, 'number', h.juz_number, 'completedAt', h.completed_at
    ) order by h.round_no desc, h.completed_at, h.juz_number), '[]'::json)
  ) into result
  from public.reading_history h
  where h.khatmah_id = k.id and h.member_id = me.mid;
  return result;
end;
$function$;

-- ---------------------------------------------------------------------------
-- الإنشاء والانضمام والمغادرة
-- ---------------------------------------------------------------------------

-- ينشئ الختمة ويجعل صاحب الجلسة مالكها وعضوًا فيها. يشترط الملف الشخصي وقناة تذكير.
-- الحدود: خمس ختمات جديدة للحساب في اليوم، وعشرون ختمة نشطة يملكها.
create or replace function public.khatmah_create(p_title text, p_dedication text, p_end date,
  p_hour integer, p_minute integer, p_access text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_title text := left(trim(coalesce(p_title, '')), 120);
  v_access text := lower(trim(coalesce(p_access, 'private')));
  v_id uuid;
  v_code text;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  if not exists (select 1 from private.profiles p where p.user_id = v_uid) then
    return json_build_object('ok', false, 'error', 'no_profile');
  end if;
  if private.channel_of(v_uid) is null then return json_build_object('ok', false, 'error', 'no_channel'); end if;
  if v_title = '' or not private.valid_end_date(p_end) or p_end < current_date
     or p_hour is null or p_hour not between 0 and 23 or p_minute is null or p_minute not between 0 and 59
     or v_access not in ('private', 'public') then
    return json_build_object('ok', false, 'error', 'invalid');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('zad-create:' || v_uid::text, 0));
  if (select count(*) from public.khatmah k
       where k.owner_id = v_uid and k.created_at >= now() - interval '24 hours') >= 5 then
    return json_build_object('ok', false, 'error', 'limit_day');
  end if;
  if (select count(*) from public.khatmah k
       where k.owner_id = v_uid
         and exists (select 1 from public.juz j where j.khatmah_id = k.id and j.status <> 'done')) >= 20 then
    return json_build_object('ok', false, 'error', 'limit_active');
  end if;

  v_code := public.gen_code();
  insert into public.khatmah (code, title, dedication, end_date, reminder_hour, reminder_minute,
                              organizer_id, organizer_code, access_type, owner_id)
  values (v_code, v_title, left(coalesce(p_dedication, ''), 500), p_end, p_hour, p_minute,
          private.new_mid(), private.sealed_organizer_code(), v_access, v_uid)
  returning id into v_id;
  insert into public.members (khatmah_id, mid, name, user_id)
  select v_id, k.organizer_id, coalesce(private.account_display_name(v_uid), ''), v_uid
    from public.khatmah k where k.id = v_id;
  insert into public.juz (khatmah_id, number) select v_id, generate_series(1, 30);
  return json_build_object('ok', true, 'code', v_code);
end;
$function$;

-- انضمام بضغطة باسم الحساب. يشترط الملف الشخصي وقناة تذكير. من كان عضوًا لا يتغيّر شيء،
-- ومن غادر من قبل يعود إلى صفه بسجلّه.
create or replace function public.khatmah_join(p_code text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  m public.members%rowtype;
  v_name text;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, ''))) for update;
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;

  perform private.adopt_telegram(v_uid);
  select * into m from public.members where khatmah_id = k.id and user_id = v_uid for update;
  if m.mid is not null and m.left_at is null then
    return json_build_object('ok', true, 'id', m.mid, 'joined', false);
  end if;

  if not exists (select 1 from private.profiles p where p.user_id = v_uid) then
    return json_build_object('ok', false, 'error', 'no_profile');
  end if;
  if private.channel_of(v_uid) is null then return json_build_object('ok', false, 'error', 'no_channel'); end if;
  if (select count(*) from public.members x where x.khatmah_id = k.id and x.left_at is null) >= 300 then
    return json_build_object('ok', false, 'error', 'full');
  end if;

  v_name := coalesce(private.account_display_name(v_uid), '');
  if m.mid is not null then
    update public.members
       set left_at = null, exempt = false,
           name = case when name_custom then name else v_name end
     where khatmah_id = k.id and mid = m.mid;
    return json_build_object('ok', true, 'id', m.mid, 'joined', true);
  end if;

  insert into public.members (khatmah_id, mid, name, user_id)
  values (k.id, private.new_mid(), v_name, v_uid)
  returning * into m;
  return json_build_object('ok', true, 'id', m.mid, 'joined', true);
end;
$function$;

-- المغادرة: تتحرّر الأجزاء غير المكتملة ويبقى السجل. المالك لا يغادر قبل نقل الإشراف.
create or replace function public.khatmah_leave(p_code text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  me public.members%rowtype;
  v_freed integer;
  v_kept integer;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  me := private.my_membership(k.id, v_uid);
  if me.mid is null then return json_build_object('ok', false, 'error', 'not_member'); end if;
  if k.owner_id = v_uid then return json_build_object('ok', false, 'error', 'owner_stays'); end if;

  select count(*) into v_kept from public.juz where khatmah_id = k.id and owner_id = me.mid and status = 'done';
  update public.juz set owner_id = null, status = 'free', done_at = null
   where khatmah_id = k.id and owner_id = me.mid and status <> 'done';
  get diagnostics v_freed = row_count;
  update public.members
     set left_at = now(), tg_chat_id = null, device = null, devices = '{}'
   where khatmah_id = k.id and mid = me.mid;
  return json_build_object('ok', true, 'freed', v_freed, 'kept', v_kept);
end;
$function$;

-- ---------------------------------------------------------------------------
-- أفعال الجزء
-- ---------------------------------------------------------------------------

-- يحجز جزءًا حرًّا لنفسه.
create or replace function public.khatmah_take(p_code text, p_num integer)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  me public.members%rowtype;
  v_upd integer;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  me := private.my_membership(k.id, v_uid);
  if me.mid is null then return json_build_object('ok', false, 'error', 'not_member'); end if;
  update public.juz set owner_id = me.mid, status = 'taken', done_at = null
   where khatmah_id = k.id and number = p_num and status = 'free';
  get diagnostics v_upd = row_count;
  if v_upd = 0 then return json_build_object('ok', false, 'error', 'taken'); end if;
  return json_build_object('ok', true);
end;
$function$;

-- يحرّر جزءًا محجوزًا: صاحبه، أو المشرف لأي جزء لم يكتمل.
create or replace function public.khatmah_release(p_code text, p_num integer)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  me public.members%rowtype;
  v_upd integer;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  me := private.my_membership(k.id, v_uid);
  if me.mid is null then return json_build_object('ok', false, 'error', 'not_member'); end if;
  update public.juz set owner_id = null, status = 'free', done_at = null
   where khatmah_id = k.id and number = p_num and status = 'taken'
     and (owner_id = me.mid or k.owner_id = v_uid);
  get diagnostics v_upd = row_count;
  if v_upd = 0 then return json_build_object('ok', false, 'error', 'not_allowed'); end if;
  return json_build_object('ok', true);
end;
$function$;

-- يعلّم الجزء مقروءًا أو يلغي ذلك: صاحبه، أو المشرف نيابة عن أي عضو أو اسم يديره.
create or replace function public.khatmah_done(p_code text, p_num integer, p_done boolean)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  me public.members%rowtype;
  j public.juz%rowtype;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  if p_done is null then return json_build_object('ok', false, 'error', 'invalid'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, ''))) for update;
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  me := private.my_membership(k.id, v_uid);
  if me.mid is null then return json_build_object('ok', false, 'error', 'not_member'); end if;
  select * into j from public.juz where khatmah_id = k.id and number = p_num;
  if j.owner_id is null then return json_build_object('ok', false, 'error', 'not_allowed'); end if;
  if j.owner_id <> me.mid and k.owner_id is distinct from v_uid then
    return json_build_object('ok', false, 'error', 'not_allowed');
  end if;
  return private.juz_mark(k.id, p_num, p_done);
end;
$function$;

-- وقت تذكير العضو في هذه الختمة: p_wants=false لا يريد تذكيرًا، والساعة null تعني وقت الختمة.
create or replace function public.khatmah_my_reminder(p_code text, p_wants boolean, p_hour integer, p_minute integer)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  me public.members%rowtype;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  me := private.my_membership(k.id, v_uid);
  if me.mid is null then return json_build_object('ok', false, 'error', 'not_member'); end if;
  if p_wants is null or (p_hour is null) <> (p_minute is null)
     or p_hour not between 0 and 23 or p_minute not between 0 and 59 then
    return json_build_object('ok', false, 'error', 'invalid');
  end if;
  update public.members
     set exempt = not p_wants,
         reminder_hour = case when p_wants then p_hour end,
         reminder_minute = case when p_wants then p_minute end
   where khatmah_id = k.id and mid = me.mid;
  return json_build_object('ok', true);
end;
$function$;

-- ---------------------------------------------------------------------------
-- الأسماء
-- ---------------------------------------------------------------------------

-- تغيير اسم في الختمة: العضو لنفسه (والفارغ يعيده إلى اسم حسابه)، والمشرف للأسماء التي يديرها.
create or replace function public.khatmah_rename(p_code text, p_mid text, p_name text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_name text := left(trim(coalesce(p_name, '')), 80);
  k public.khatmah%rowtype;
  me public.members%rowtype;
  t public.members%rowtype;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  me := private.my_membership(k.id, v_uid);
  if me.mid is null then return json_build_object('ok', false, 'error', 'not_member'); end if;
  select * into t from public.members where khatmah_id = k.id and mid = p_mid and left_at is null;
  if t.mid is null then return json_build_object('ok', false, 'error', 'not_found'); end if;

  if t.mid = me.mid then
    if v_name = '' then
      update public.members
         set name_custom = false, name = coalesce(private.account_display_name(v_uid), name)
       where khatmah_id = k.id and mid = me.mid
      returning * into t;
    else
      update public.members set name_custom = true, name = v_name
       where khatmah_id = k.id and mid = me.mid
      returning * into t;
    end if;
    return json_build_object('ok', true, 'name', t.name);
  end if;

  if k.owner_id is distinct from v_uid or t.user_id is not null or t.tg_chat_id is not null then
    return json_build_object('ok', false, 'error', 'not_allowed');
  end if;
  if v_name = '' then return json_build_object('ok', false, 'error', 'invalid'); end if;
  update public.members set name = v_name where khatmah_id = k.id and mid = t.mid;
  return json_build_object('ok', true, 'name', v_name);
end;
$function$;

-- ---------------------------------------------------------------------------
-- المشرف
-- ---------------------------------------------------------------------------

-- إعدادات الختمة.
create or replace function public.khatmah_settings(p_code text, p_title text, p_dedication text, p_end date,
  p_hour integer, p_minute integer, p_access text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_access text := lower(trim(coalesce(p_access, '')));
  k public.khatmah%rowtype;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from v_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  if p_end is null or (p_end is distinct from k.end_date and not private.valid_end_date(p_end))
     or p_hour is null or p_hour not between 0 and 23 or p_minute is null or p_minute not between 0 and 59
     or v_access not in ('private', 'public') then
    return json_build_object('ok', false, 'error', 'invalid');
  end if;
  update public.khatmah
     set title = coalesce(nullif(left(trim(p_title), 120), ''), title),
         dedication = left(coalesce(p_dedication, dedication), 500),
         end_date = p_end, reminder_hour = p_hour, reminder_minute = p_minute, access_type = v_access
   where id = k.id;
  return json_build_object('ok', true);
end;
$function$;

-- يضيف اسمًا يديره المشرف (لمن لا يستعمل التطبيق).
create or replace function public.khatmah_add_name(p_code text, p_name text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_name text := left(trim(coalesce(p_name, '')), 80);
  k public.khatmah%rowtype;
  v_mid text := private.new_mid();
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, ''))) for update;
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from v_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  if v_name = '' then return json_build_object('ok', false, 'error', 'invalid'); end if;
  if (select count(*) from public.members x where x.khatmah_id = k.id and x.left_at is null) >= 300 then
    return json_build_object('ok', false, 'error', 'full');
  end if;
  insert into public.members (khatmah_id, mid, name) values (k.id, v_mid, v_name);
  return json_build_object('ok', true, 'id', v_mid, 'name', v_name);
end;
$function$;

-- يسند جزءًا لم يكتمل إلى عضو أو اسم يديره.
create or replace function public.khatmah_assign(p_code text, p_num integer, p_mid text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  t public.members%rowtype;
  v_status text;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from v_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  select * into t from public.members where khatmah_id = k.id and mid = p_mid and left_at is null;
  if t.mid is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  select status into v_status from public.juz where khatmah_id = k.id and number = p_num;
  if v_status is null then return json_build_object('ok', false, 'error', 'invalid'); end if;
  if v_status = 'done' then return json_build_object('ok', false, 'error', 'done'); end if;
  update public.juz set owner_id = t.mid, status = 'taken', done_at = null where khatmah_id = k.id and number = p_num;
  return json_build_object('ok', true, 'name', t.name);
end;
$function$;

-- يدمج اسمًا بلا حساب في عضو آخر: تنتقل أجزاؤه وسجلّه، ويُحذف الاسم.
create or replace function public.khatmah_merge(p_code text, p_from text, p_into text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  a public.members%rowtype;
  b public.members%rowtype;
  v_moved integer;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, ''))) for update;
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from v_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  select * into a from public.members where khatmah_id = k.id and mid = p_from;
  select * into b from public.members where khatmah_id = k.id and mid = p_into and left_at is null;
  if a.mid is null or b.mid is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if a.mid = b.mid or a.user_id is not null or a.mid = k.organizer_id then
    return json_build_object('ok', false, 'error', 'not_allowed');
  end if;
  -- عضو قديم بلا حساب يُدمج في اسم بلا حساب: يبقى تذكيره على تيليغرام.
  if b.user_id is null and b.tg_chat_id is null and a.tg_chat_id is not null then
    update public.members set tg_chat_id = null where khatmah_id = k.id and mid = a.mid;
    update public.members set tg_chat_id = a.tg_chat_id where khatmah_id = k.id and mid = b.mid;
  end if;
  v_moved := private.merge_member_rows(k.id, a.mid, b.mid);
  return json_build_object('ok', true, 'moved', v_moved, 'name', b.name);
end;
$function$;

-- يحذف عضوًا أو اسمًا من الختمة مع أجزائه وسجلّه (كما يفعل remove_member).
create or replace function public.khatmah_remove(p_code text, p_mid text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  t public.members%rowtype;
  v_freed integer;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from v_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  select * into t from public.members where khatmah_id = k.id and mid = p_mid;
  if t.mid is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if t.mid = k.organizer_id or t.user_id = v_uid then return json_build_object('ok', false, 'error', 'owner_stays'); end if;
  update public.juz set owner_id = null, status = 'free', done_at = null where khatmah_id = k.id and owner_id = t.mid;
  get diagnostics v_freed = row_count;
  delete from public.reading_history where khatmah_id = k.id and member_id = t.mid;
  delete from public.members where khatmah_id = k.id and mid = t.mid;
  return json_build_object('ok', true, 'name', t.name, 'freed', v_freed);
end;
$function$;

-- ينقل الإشراف إلى عضو له حساب.
create or replace function public.khatmah_transfer(p_code text, p_mid text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  k public.khatmah%rowtype;
  t public.members%rowtype;
begin
  if v_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, ''))) for update;
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from v_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  select * into t from public.members where khatmah_id = k.id and mid = p_mid and left_at is null;
  if t.mid is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if t.user_id is null or t.user_id = v_uid then return json_build_object('ok', false, 'error', 'not_allowed'); end if;
  update public.khatmah
     set owner_id = t.user_id, organizer_id = t.mid, organizer_code = private.sealed_organizer_code()
   where id = k.id;
  delete from private.organizer_code_attempts where khatmah_id = k.id;
  return json_build_object('ok', true, 'name', t.name);
end;
$function$;

-- ---------------------------------------------------------------------------
-- للخادم وحده: الأفعال التي تُبلَّغ فيها الأعضاء (announce وcancel-khatmah وsend-message).
-- الوظيفة تتحقق من جلسة المستخدم ثم تمرّر معرّفه.
-- ---------------------------------------------------------------------------

create or replace function public.khatmah_new_round(p_uid uuid, p_code text, p_end date, p_request text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  k public.khatmah%rowtype;
begin
  if p_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  if not private.valid_end_date(p_end) or coalesce(trim(p_request), '') = '' then
    return json_build_object('ok', false, 'error', 'invalid');
  end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from p_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  return private.start_round(k.id, p_end, p_request);
end;
$function$;

create or replace function public.khatmah_end(p_uid uuid, p_code text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  k public.khatmah%rowtype;
begin
  if p_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, ''))) for update;
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from p_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  return private.end_khatmah(k.id);
end;
$function$;

-- من تصلهم رسالة المشرف: عضو واحد (p_to) أو كل الأعضاء.
create or replace function public.khatmah_message_targets(p_uid uuid, p_code text, p_to text default null)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  k public.khatmah%rowtype;
  cs json;
begin
  if p_uid is null then return json_build_object('ok', false, 'error', 'not_signed_in'); end if;
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'not_found'); end if;
  if k.owner_id is distinct from p_uid then return json_build_object('ok', false, 'error', 'not_owner'); end if;
  if p_to is not null and not exists (
    select 1 from public.members m where m.khatmah_id = k.id and m.mid = p_to and m.left_at is null
  ) then
    return json_build_object('ok', false, 'error', 'not_found');
  end if;
  cs := private.member_routes(k.id, p_to);
  if p_to is not null and json_array_length(cs) = 0 then
    return json_build_object('ok', false, 'error', 'no_channel');
  end if;
  return json_build_object('ok', true, 'title', k.title, 'code', k.code, 'chats', cs);
end;
$function$;

-- ---------------------------------------------------------------------------
-- الدوال القديمة: تعمل كما هي، مع ثلاثة تعديلات حتى لا تتعارض مع الحسابات
-- ---------------------------------------------------------------------------

-- ١. عضوية لها حساب لا يأخذها جهاز آخر بالاسم: صاحبها يدخل بحسابه.
CREATE OR REPLACE FUNCTION public.sign_in(p_code text, p_id text, p_name text, p_device text, p_org_code text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k public.khatmah%rowtype; m public.members%rowtype; v_name text := left(trim(coalesce(p_name, '')), 80);
begin
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'لا توجد ختمة بهذا الرمز'); end if;
  if p_device is null or p_device = '' or length(p_device) > 200 then
    return json_build_object('ok', false, 'error', 'تعذّر التعرّف على الجهاز');
  end if;
  if coalesce(p_id, '') = '' or length(p_id) > 120 or v_name = '' then
    return json_build_object('ok', false, 'error', 'الاسم غير صالح');
  end if;
  if p_id = k.organizer_id then
    if not private.organizer_code_ok(k.id, p_org_code, p_device) then
      return json_build_object('ok', false, 'needCode', true);
    end if;
    select * into m from public.members where khatmah_id = k.id and mid = p_id;
    if m.mid is null then
      insert into public.members (khatmah_id, mid, name, device, devices)
      values (k.id, p_id, v_name, p_device, array[p_device]) returning * into m;
    else
      update public.members
         set device = p_device,
             devices = (select array(select distinct x from unnest(devices || array[device, p_device]) as x where coalesce(x, '') <> '')),
             left_at = null
       where khatmah_id = k.id and mid = p_id returning * into m;
    end if;
    return json_build_object('ok', true, 'id', m.mid, 'name', m.name, 'isOrganizer', true);
  end if;
  select * into m from public.members where khatmah_id = k.id and mid = p_id for update;
  if m.mid is null then
    if (select count(*) from public.members where khatmah_id = k.id) >= 300 then
      return json_build_object('ok', false, 'error', 'اكتمل عدد الأسماء في هذه الختمة');
    end if;
    insert into public.members (khatmah_id, mid, name, device, devices)
    values (k.id, p_id, v_name, p_device, array[p_device]) returning * into m;
    return json_build_object('ok', true, 'id', m.mid, 'name', m.name, 'isOrganizer', false);
  end if;
  if m.user_id is not null and m.device is distinct from p_device and not (p_device = any(m.devices)) then
    return json_build_object('ok', false, 'taken', true, 'name', m.name, 'linked', true);
  end if;
  if m.left_at is not null then
    update public.members set device = p_device, devices = array[p_device], name = v_name, left_at = null, exempt = false, name_open_permanently = false
     where khatmah_id = k.id and mid = p_id returning * into m;
    return json_build_object('ok', true, 'id', m.mid, 'name', m.name, 'isOrganizer', false);
  end if;
  if (m.device is null or m.device = '') and cardinality(m.devices) = 0 then
    update public.members set device = p_device, devices = array[p_device] where khatmah_id = k.id and mid = p_id returning * into m;
    return json_build_object('ok', true, 'id', m.mid, 'name', m.name, 'isOrganizer', false);
  end if;
  if m.device is distinct from p_device and not (p_device = any(m.devices)) then
    insert into public.events (kind, device, code, source)
    values ('name_taken', left(md5(p_device), 12), k.code,
            case when m.tg_chat_id is not null then 'linked' else 'unlinked' end);
    return json_build_object('ok', false, 'taken', true, 'name', m.name, 'linked', m.tg_chat_id is not null);
  end if;
  return json_build_object('ok', true, 'id', m.mid, 'name', m.name, 'isOrganizer', false);
end;
$function$;

-- ٢. نقل الإشراف برمز المشرف ينقل ملكية الختمة أيضًا (إلى حساب العضو إن كان له حساب).
create or replace function public.transfer_organizer(p_code text, p_org_code text, p_device text, p_to text, p_new_code text)
returns json language plpgsql security definer set search_path = public
as $$
declare k public.khatmah%rowtype; m public.members%rowtype; v_new text := trim(coalesce(p_new_code, ''));
begin
  select * into k from public.khatmah where code = upper(trim(coalesce(p_code, '')));
  if k.id is null then return json_build_object('ok', false, 'error', 'لا توجد ختمة بهذا الرمز'); end if;
  if not public._organizer_device_ok(k.id, p_org_code, p_device) then return json_build_object('ok', false, 'error', 'رمز المشرف أو جهازه غير صحيح'); end if;
  if length(v_new) < 6 or length(v_new) > 64 then return json_build_object('ok', false, 'error', 'اختر رمزًا للمشرف الجديد، ستة محارف فأكثر'); end if;
  select * into m from public.members where khatmah_id = k.id and mid = p_to and left_at is null;
  if m.mid is null then return json_build_object('ok', false, 'error', 'لا يوجد مشارك بهذا الاسم'); end if;
  if m.mid = k.organizer_id then return json_build_object('ok', false, 'error', 'هو المشرف الحالي'); end if;
  update public.khatmah set organizer_id = m.mid, organizer_code = private.hash_organizer_code(v_new), owner_id = m.user_id where id = k.id;
  delete from private.organizer_code_attempts where khatmah_id = k.id;
  return json_build_object('ok', true, 'name', m.name, 'id', m.mid);
end;
$$;

-- ٣. الختمة التي فيها عضو بحساب ليست «مهجورة»: لصاحبها قناة كمن ربط تيليغرام.
CREATE OR REPLACE FUNCTION public.purge_abandoned()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  with dead as (
    select k.id
      from khatmah k
     where k.created_at < now() - interval '1 day'
       and not exists (select 1 from members m
                        where m.khatmah_id = k.id and (m.tg_chat_id is not null or m.user_id is not null))
       and not exists (select 1 from juz j
                        where j.khatmah_id = k.id and j.status <> 'free')
       and (select count(*) from members m where m.khatmah_id = k.id) <= 1
  )
  delete from khatmah where id in (select id from dead);
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'deleted', n);
end $function$;

-- إنهاء الختمة برمز المشرف: يُبلَّغ الأعضاء بقنواتهم (كان تيليغرام وحده).
CREATE OR REPLACE FUNCTION public.delete_khatmah(p_code text, p_org_code text, p_device text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k public.khatmah%rowtype;
begin
  select * into k from public.khatmah where code = upper(trim(p_code));
  if k.id is null or not public._organizer_device_ok(k.id, p_org_code, p_device) then
    return json_build_object('ok', false, 'error', 'الرمز أو الجهاز غير صحيح');
  end if;
  return private.end_khatmah(k.id);
end;
$function$;

-- بدء دورة برمز المشرف: المنطق نفسه في private.start_round.
CREATE OR REPLACE FUNCTION public.new_round_info(p_code text, p_org_code text, p_end date, p_device text, p_request text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k public.khatmah%rowtype;
  result json;
begin
  if p_end is null or coalesce(trim(p_request), '') = '' then
    return json_build_object('ok', false, 'error', 'بيانات ناقصة');
  end if;
  select * into k from public.khatmah where code = upper(trim(p_code)) for update;
  if k.id is null or not public._organizer_device_ok(k.id, p_org_code, p_device) then
    return json_build_object('ok', false, 'error', 'الرمز أو الجهاز غير صحيح');
  end if;
  result := private.start_round(k.id, p_end, p_request);
  if result->>'error' = 'request_old' then
    return json_build_object('ok', false, 'error', 'هذا طلب قديم');
  end if;
  return result;
end;
$function$;

-- ---------------------------------------------------------------------------
-- الصلاحيات
-- ---------------------------------------------------------------------------
revoke all on function private.new_mid from public, anon, authenticated, service_role;
revoke all on function private.sealed_organizer_code from public, anon, authenticated, service_role;
revoke all on function private.my_membership from public, anon, authenticated, service_role;
revoke all on function private.juz_mark from public, anon, authenticated, service_role;
revoke all on function private.start_round from public, anon, authenticated, service_role;
revoke all on function private.member_routes from public, anon, authenticated, service_role;
revoke all on function private.end_khatmah from public, anon, authenticated, service_role;
revoke all on function private.valid_end_date from public, anon, authenticated, service_role;

revoke all on function public.khatmah_view from public, anon, authenticated, service_role;
revoke all on function public.khatmah_mine from public, anon, authenticated, service_role;
revoke all on function public.khatmah_history from public, anon, authenticated, service_role;
revoke all on function public.khatmah_create from public, anon, authenticated, service_role;
revoke all on function public.khatmah_join from public, anon, authenticated, service_role;
revoke all on function public.khatmah_leave from public, anon, authenticated, service_role;
revoke all on function public.khatmah_take from public, anon, authenticated, service_role;
revoke all on function public.khatmah_release from public, anon, authenticated, service_role;
revoke all on function public.khatmah_done from public, anon, authenticated, service_role;
revoke all on function public.khatmah_my_reminder from public, anon, authenticated, service_role;
revoke all on function public.khatmah_rename from public, anon, authenticated, service_role;
revoke all on function public.khatmah_settings from public, anon, authenticated, service_role;
revoke all on function public.khatmah_add_name from public, anon, authenticated, service_role;
revoke all on function public.khatmah_assign from public, anon, authenticated, service_role;
revoke all on function public.khatmah_merge from public, anon, authenticated, service_role;
revoke all on function public.khatmah_remove from public, anon, authenticated, service_role;
revoke all on function public.khatmah_transfer from public, anon, authenticated, service_role;
revoke all on function public.khatmah_new_round from public, anon, authenticated, service_role;
revoke all on function public.khatmah_end from public, anon, authenticated, service_role;
revoke all on function public.khatmah_message_targets from public, anon, authenticated, service_role;

grant execute on function public.khatmah_view to anon, authenticated;
grant execute on function public.khatmah_mine, public.khatmah_history, public.khatmah_create, public.khatmah_join,
  public.khatmah_leave, public.khatmah_take, public.khatmah_release, public.khatmah_done, public.khatmah_my_reminder,
  public.khatmah_rename, public.khatmah_settings, public.khatmah_add_name, public.khatmah_assign, public.khatmah_merge,
  public.khatmah_remove, public.khatmah_transfer to authenticated;
grant execute on function public.khatmah_new_round, public.khatmah_end, public.khatmah_message_targets to service_role;
