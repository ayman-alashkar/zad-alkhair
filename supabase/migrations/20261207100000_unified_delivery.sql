-- الختمات بالحساب، الخطوة ٤: طريق تسليم موحّد.
-- كل إشعار (تذكير، إتمام جزء، إتمام ختمة، دورة جديدة، رسالة المشرف) يذهب إلى صاحبه بقناته:
-- عضو له حساب يتبع قناة حسابه (private.channel_of، ومعها اختياره بين تيليغرام وإشعارات التطبيق)،
-- وعضو قديم بلا حساب يبقى على محادثة تيليغرام التي ربطها. القرار في مكان واحد: private.member_route.
-- والتذكير بساعة كل عضو في بلده (توقيت حسابه)، أو بتوقيت التطبيق لمن لا توقيت له.

-- ١. الطابور يعرف القناة: تيليغرام (chat_id) أو إشعارات التطبيق (user_id).
alter table public.notification_deliveries
  alter column chat_id drop not null,
  add column channel text not null default 'telegram',
  add column user_id uuid references auth.users (id) on delete cascade,
  add constraint notification_deliveries_channel_check check (channel in ('telegram', 'push')),
  add constraint notification_deliveries_target_check check (
    (channel = 'telegram' and chat_id is not null) or (channel = 'push' and user_id is not null));

-- ٢. طريق العضو: {channel, chat, user_id} أو null إن لم تكن له قناة.
create or replace function private.member_route(p_khatmah uuid, p_mid text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  m public.members%rowtype;
  c jsonb;
begin
  select * into m from public.members where khatmah_id = p_khatmah and mid = p_mid;
  if m.mid is null then return null; end if;
  if m.user_id is not null then
    c := private.channel_of(m.user_id);
    if c is null then return null; end if;
    return c || jsonb_build_object('user_id', m.user_id);
  end if;
  if m.tg_chat_id is null then return null; end if;
  return jsonb_build_object('channel', 'telegram', 'chat', m.tg_chat_id);
end;
$function$;

-- كل صف يدخل الطابور يأخذ طريق صاحبه من هنا، أيًّا كان من أدخله؛ ومن لا قناة له لا يدخل.
create or replace function private.route_delivery()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r jsonb := private.member_route(new.khatmah_id, new.recipient);
begin
  if r is null then return null; end if;
  new.channel := r->>'channel';
  new.chat_id := (r->>'chat')::bigint;
  new.user_id := (r->>'user_id')::uuid;
  return new;
end;
$function$;

create trigger notification_deliveries_route
  before insert on public.notification_deliveries
  for each row execute function private.route_delivery();

-- ٣. اكتمال الختمة (من المشغّل): كل عضو باقٍ في الختمة، لا من ربط تيليغرام وحده.
create or replace function private.capture_khatmah_completion() returns trigger
language plpgsql security definer set search_path='' as $$
declare k public.khatmah%rowtype; inserted integer;
begin
 select * into k from public.khatmah where id=new.khatmah_id for update;
 if (select count(*) from public.juz where khatmah_id=k.id and status='done')<>30
 then return new; end if;
 insert into private.completed_khatmahs(khatmah_id,round_no,code,dedication,readers,days)
 select k.id,k.round_no,k.code,k.dedication,count(distinct owner_id),
 greatest(1,coalesce(max(done_at)::date-min(done_at)::date+1,1))
 from public.juz where khatmah_id=k.id and status='done'
 on conflict do nothing;
 get diagnostics inserted=row_count;
 if inserted=0 then return new; end if;
 insert into public.notification_deliveries(khatmah_id,round_no,kind,recipient,reference,chat_id)
 select k.id,k.round_no,'done_khatmah',m.mid,'',m.tg_chat_id
 from public.members m where m.khatmah_id=k.id and m.left_at is null
   and (m.tg_chat_id is not null or m.user_id is not null)
 on conflict(kind,khatmah_id,round_no,recipient,reference) do nothing;
 -- A dispatch failure must not undo the reader's completed part.
 begin
   perform private.dispatch_completion_notifications();
 exception when others then
   raise warning 'Completion queued; immediate dispatch failed: %', SQLERRM;
 end;
 return new;
end $$;

create or replace function public.claim_completion_notifications() returns json
language sql security definer set search_path='' as $$
 with eligible as (
   select d.id from public.notification_deliveries d
   join private.completed_khatmahs c using(khatmah_id,round_no)
   where d.kind='done_khatmah' and d.status='pending'
   and (d.claimed_at is null or d.claimed_at<now()-interval '15 minutes')
   order by d.created_at,d.id
   limit 100 for update of d skip locked
 ), claimed as (
   update public.notification_deliveries d
   set claimed_at=now(),attempts=attempts+1
   from eligible e where d.id=e.id
   returning d.*
 )
 select coalesce(json_agg(json_build_object(
 'deliveryId',d.id,'channel',d.channel,'chatId',d.chat_id,'userId',d.user_id,'code',c.code,
 'dedication',c.dedication,'readers',c.readers,'days',c.days
 )),'[]'::json)
 from claimed d join private.completed_khatmahs c using(khatmah_id,round_no);
$$;

-- ٤. إشعار اكتمال الختمة من الواجهة (announce).
CREATE OR REPLACE FUNCTION public.khatmah_done_info(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k public.khatmah%rowtype;
  readers int;
  days int;
  cs json;
begin
  select * into k from public.khatmah where code = upper(trim(p_code));
  if k.id is null then return json_build_object('ok', true, 'skip', true); end if;
  if exists (select 1 from public.juz where khatmah_id = k.id and status <> 'done') then
    return json_build_object('ok', true, 'skip', true);
  end if;

  select count(distinct owner_id) into readers
    from public.juz where khatmah_id = k.id and status = 'done' and owner_id is not null;
  select greatest(1, coalesce((max(done_at)::date - min(done_at)::date) + 1, 1)) into days
    from public.juz where khatmah_id = k.id and status = 'done';

  insert into public.notification_deliveries as existing(
    khatmah_id, round_no, kind, recipient, reference, chat_id
  )
  select k.id, k.round_no, 'done_khatmah', m.mid, '', m.tg_chat_id
    from public.members m
   where m.khatmah_id = k.id and (m.tg_chat_id is not null or m.user_id is not null)
  on conflict (kind, khatmah_id, round_no, recipient, reference)
  do update set chat_id = excluded.chat_id, channel = excluded.channel, user_id = excluded.user_id
    where existing.status = 'pending';

  with claimed as (
    update public.notification_deliveries d
       set claimed_at = now(), attempts = attempts + 1
     where d.kind = 'done_khatmah'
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
    where d.kind = 'done_khatmah' and d.khatmah_id = k.id
      and d.round_no = k.round_no and d.status = 'pending'
  ) then
    return json_build_object('ok', false, 'retry', true);
  end if;

  return json_build_object(
    'ok', true, 'title', k.title, 'dedication', k.dedication,
    'readers', readers, 'days', days, 'chats', cs
  );
end;
$function$;

-- ٥. بدء دورة جديدة.
CREATE OR REPLACE FUNCTION public.new_round_info(p_code text, p_org_code text, p_end date, p_device text, p_request text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k public.khatmah%rowtype;
  request_round integer;
  cs json;
begin
  if p_end is null or coalesce(trim(p_request), '') = '' then
    return json_build_object('ok', false, 'error', 'بيانات ناقصة');
  end if;

  select * into k from public.khatmah
   where code = upper(trim(p_code)) for update;
  if k.id is null or not public._organizer_device_ok(k.id, p_org_code, p_device) then
    return json_build_object('ok', false, 'error', 'الرمز أو الجهاز غير صحيح');
  end if;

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
    insert into public.round_requests(khatmah_id, request_key, round_no)
    values (k.id, left(p_request, 160), k.round_no);
  elsif request_round <> k.round_no then
    return json_build_object('ok', false, 'error', 'هذا طلب قديم');
  end if;

  insert into public.notification_deliveries as existing(
    khatmah_id, round_no, kind, recipient, reference, chat_id
  )
  select k.id, k.round_no, 'new_round', m.mid, '', m.tg_chat_id
    from public.members m
   where m.khatmah_id = k.id and (m.tg_chat_id is not null or m.user_id is not null)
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

-- ٦. شكر إتمام الجزء (notify-done).
CREATE OR REPLACE FUNCTION public.chat_for_done(p_code text, p_id text, p_num integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k public.khatmah%rowtype;
  m public.members%rowtype;
  d public.notification_deliveries%rowtype;
  d_status text;
  free_n int;
  mine int[];
begin
  select * into k from public.khatmah where code = upper(trim(p_code));
  if k.id is null or p_num not between 1 and 30 then
    return json_build_object('ok', true, 'skip', true);
  end if;
  if not exists (
    select 1 from public.juz
    where khatmah_id = k.id and number = p_num
      and owner_id = p_id and status = 'done'
  ) then
    return json_build_object('ok', true, 'skip', true);
  end if;
  select * into m from public.members where khatmah_id = k.id and mid = p_id;
  if m.tg_chat_id is null and m.user_id is null then
    return json_build_object('ok', true, 'skip', true);
  end if;

  insert into public.notification_deliveries as existing(
    khatmah_id, round_no, kind, recipient, reference, chat_id
  ) values (k.id, k.round_no, 'done_part', p_id, p_num::text, m.tg_chat_id)
  on conflict (kind, khatmah_id, round_no, recipient, reference)
  do update set chat_id = excluded.chat_id, channel = excluded.channel, user_id = excluded.user_id
    where existing.status = 'pending';

  update public.notification_deliveries
     set claimed_at = now(), attempts = attempts + 1
   where kind = 'done_part'
     and khatmah_id = k.id
     and round_no = k.round_no
     and recipient = p_id
     and reference = p_num::text
     and status = 'pending'
     and (claimed_at is null or claimed_at < now() - interval '15 minutes')
  returning * into d;

  if d.id is null then
    select status into d_status
      from public.notification_deliveries
     where kind = 'done_part'
       and khatmah_id = k.id
       and round_no = k.round_no
       and recipient = p_id
       and reference = p_num::text;
    if d_status = 'pending' then
      return json_build_object('ok', false, 'retry', true);
    end if;
    return json_build_object('ok', true, 'skip', true);
  end if;

  select count(*) into free_n from public.juz
   where khatmah_id = k.id and status = 'free';
  select coalesce(array_agg(number order by number), '{}') into mine
    from public.juz
   where khatmah_id = k.id and owner_id = p_id and status = 'taken';

  return json_build_object(
    'ok', true, 'deliveryId', d.id, 'channel', d.channel, 'chatId', d.chat_id, 'userId', d.user_id,
    'name', m.name, 'freeCount', free_n, 'mine', mine
  );
end;
$function$;

-- ٧. التذكير اليومي بساعة كل عضو: توقيت حسابه، أو توقيت التطبيق (p_zone) لمن لا توقيت له.
--    تحلّ محل due_reminders، التي تبقى حتى الخطوة الأخيرة ثم تُحذف.
create or replace function public.reminders_due(p_zone text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_zone text := coalesce((select z.name from pg_catalog.pg_timezone_names z where z.name = p_zone), 'Asia/Damascus');
  result json;
begin
  insert into public.notification_deliveries as existing(
    khatmah_id, round_no, kind, recipient, reference, chat_id
  )
  select distinct k.id, k.round_no, 'reminder', m.mid, t.local_now::date::text, m.tg_chat_id
    from public.khatmah k
    join public.members m
      on m.khatmah_id = k.id
     and m.left_at is null
     and coalesce(m.exempt, false) = false
     and (m.tg_chat_id is not null or m.user_id is not null)
    left join private.profiles p on p.user_id = m.user_id
    cross join lateral (select now() at time zone coalesce(p.time_zone, v_zone) as local_now) t
   where extract(hour from t.local_now) = coalesce(m.reminder_hour, k.reminder_hour)
     and extract(minute from t.local_now) >= coalesce(m.reminder_minute, k.reminder_minute)
     and extract(minute from t.local_now) <  coalesce(m.reminder_minute, k.reminder_minute) + 10
     and k.end_date >= t.local_now::date - 7
     and exists (
       select 1 from public.juz j
       where j.khatmah_id = k.id and j.owner_id = m.mid and j.status = 'taken'
     )
  on conflict (kind, khatmah_id, round_no, recipient, reference)
  do update set chat_id = excluded.chat_id, channel = excluded.channel, user_id = excluded.user_id
    where existing.status = 'pending';

  with claimed as (
    update public.notification_deliveries d
       set claimed_at = now(), attempts = attempts + 1
     where d.kind = 'reminder'
       and d.status = 'pending'
       and d.created_at > now() - interval '20 hours'
       and (d.claimed_at is null or d.claimed_at < now() - interval '15 minutes')
    returning d.id, d.khatmah_id, d.round_no, d.recipient, d.channel, d.chat_id, d.user_id, d.reference
  ), groups as (
    select
      c.id as delivery_id, c.channel, c.chat_id, c.user_id, c.recipient, c.reference::date as local_date,
      k.id as khatmah_id, k.code, k.title, k.dedication, k.end_date, m.name,
      array_agg(j.number order by j.number) as juz_numbers,
      (select count(*) from public.juz x where x.khatmah_id = k.id and x.status = 'done') as done_count,
      (select count(*) from public.juz x where x.khatmah_id = k.id and x.status = 'free') as free_count,
      (select count(*) from public.juz x where x.khatmah_id = k.id and x.status <> 'done') as remaining
    from claimed c
    join public.khatmah k on k.id = c.khatmah_id and k.round_no = c.round_no
    join public.members m on m.khatmah_id = k.id and m.mid = c.recipient
    join public.juz j on j.khatmah_id = k.id and j.owner_id = c.recipient and j.status = 'taken'
    group by c.id, c.channel, c.chat_id, c.user_id, c.recipient, c.reference, k.id, k.code, k.title,
             k.dedication, k.end_date, m.name
  )
  select coalesce(json_agg(json_build_object(
    'deliveryId', g.delivery_id,
    'channel', g.channel,
    'chatId', g.chat_id,
    'userId', g.user_id,
    'name', g.name,
    'juz', g.juz_numbers,
    'code', g.code,
    'endDate', g.end_date,
    'title', g.title,
    'dedication', g.dedication,
    'doneCount', g.done_count,
    'freeCount', g.free_count,
    'remaining', g.remaining,
    'daysLeft', g.end_date - g.local_date
  )), '[]'::json) into result
  from groups g;
  return result;
end;
$function$;

-- ٨. رسائل المشرف: بالطريق نفسه.
CREATE OR REPLACE FUNCTION public.chat_of(p_code text, p_org_code text, p_id text, p_device text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k public.khatmah%rowtype; m public.members%rowtype; r jsonb;
begin
  select * into k from public.khatmah where code = upper(trim(p_code));
  if k.id is null or not public._organizer_device_ok(k.id, p_org_code, p_device) then
    return json_build_object('ok', false, 'error', 'الرمز أو الجهاز غير صحيح');
  end if;
  select * into m from public.members where khatmah_id = k.id and mid = p_id;
  if m.mid is null then return json_build_object('ok', false, 'error', 'الاسم غير موجود'); end if;
  r := private.member_route(k.id, m.mid);
  if r is null then
    return json_build_object('ok', false, 'error', 'لم يفعّل التذكير، فلا سبيل لمراسلته');
  end if;
  return json_build_object('ok', true, 'title', k.title, 'code', k.code,
    'chats', json_build_array(json_build_object('channel', r->>'channel', 'chatId', (r->>'chat')::bigint,
      'userId', r->>'user_id', 'name', m.name)));
end;
$function$;

CREATE OR REPLACE FUNCTION public.chats_all(p_code text, p_org_code text, p_device text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k public.khatmah%rowtype; cs json;
begin
  select * into k from public.khatmah where code = upper(trim(p_code));
  if k.id is null or not public._organizer_device_ok(k.id, p_org_code, p_device) then
    return json_build_object('ok', false, 'error', 'الرمز أو الجهاز غير صحيح');
  end if;
  select coalesce(json_agg(json_build_object('channel', r.route->>'channel', 'chatId', (r.route->>'chat')::bigint,
           'userId', r.route->>'user_id', 'name', r.name)), '[]'::json)
    into cs
    from (select m.name, private.member_route(k.id, m.mid) as route
            from public.members m where m.khatmah_id = k.id and m.left_at is null) r
   where r.route is not null;
  return json_build_object('ok', true, 'title', k.title, 'code', k.code, 'chats', cs);
end;
$function$;

revoke all on function private.member_route from public, anon, authenticated, service_role;
revoke all on function private.route_delivery from public, anon, authenticated, service_role;
revoke all on function public.reminders_due from public, anon, authenticated, service_role;
grant execute on function public.reminders_due to service_role;
