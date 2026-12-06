-- الختمات بالحساب، الخطوة ٣: إشعارات التطبيق (اشتراكات الأجهزة، واختيار القناة، والتوقيت)،
-- واسم العضو في كل ختمة.

-- ١. اسم العضو في الختمة يتبع اسم حسابه، إلا إن غيّره العضو في تلك الختمة (name_custom)،
--    فيبقى ما اختاره فيها ولا يمسّه تعديل الحساب. وعند الالتحاق بعضوية قديمة يبقى اسمها القديم
--    إن كان غير اسم الحساب، لأنه الاسم الذي اختاره صاحبه في تلك الختمة.
alter table public.members add column name_custom boolean not null default false;

create or replace function private.sync_member_names()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  update public.members m
     set name = left(new.first_name || ' ' || new.family_name, 80)
   where m.user_id = new.user_id
     and not m.name_custom
     and m.name is distinct from left(new.first_name || ' ' || new.family_name, 80);
  return null;
end;
$function$;

create or replace function private.adopt_telegram(p_uid uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_chat bigint := private.telegram_chat_of(p_uid);
  v_name text := private.account_display_name(p_uid);
  r record;
  v_dup text;
  v_count integer := 0;
begin
  if p_uid is null or v_chat is null then return 0; end if;
  for r in
    select m.khatmah_id, m.mid, m.name from public.members m
     where m.tg_chat_id = v_chat and m.user_id is null
     order by m.left_at nulls first, m.created_at
     for update
  loop
    select d.mid into v_dup from public.members d where d.khatmah_id = r.khatmah_id and d.user_id = p_uid;
    if v_dup is not null then
      if exists (select 1 from public.khatmah k where k.id = r.khatmah_id and k.organizer_id = v_dup) then
        continue;
      end if;
      perform private.merge_member_rows(r.khatmah_id, v_dup, r.mid);
    end if;
    update public.members
       set user_id = p_uid,
           name_custom = v_name is not null and r.name is distinct from v_name
     where khatmah_id = r.khatmah_id and mid = r.mid;
    update public.khatmah
       set owner_id = p_uid
     where id = r.khatmah_id and organizer_id = r.mid and owner_id is null;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- ٢. اشتراك هذا الجهاز في إشعارات التطبيق. الجهاز نفسه قد يدخله حساب آخر بعد خروج الأول،
--    فيصير اشتراكه للحساب الداخل. وللحساب عشرة أجهزة على الأكثر، ويُترك الأقدم.
create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null then return false; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1024
     or coalesce(char_length(p_p256dh), 0) not between 20 and 200
     or coalesce(char_length(p_auth), 0) not between 8 and 100 then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  insert into private.push_subscriptions as s (user_id, endpoint, p256dh, auth, ua)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(p_ua, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua,
        failures = 0,
        created_at = case when s.user_id = excluded.user_id then s.created_at else now() end;
  delete from private.push_subscriptions
   where id in (select id from private.push_subscriptions where user_id = v_uid
                 order by coalesce(last_ok_at, created_at) desc offset 10);
  return true;
end;
$function$;

create or replace function public.push_unsubscribe(p_endpoint text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null then return false; end if;
  delete from private.push_subscriptions where endpoint = p_endpoint and user_id = v_uid;
  return found;
end;
$function$;

-- ٣. القناة التي يختارها من له القناتان، وتوقيت الجهاز لموعد التذكير.
create or replace function public.account_notify_via(p_via text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null or p_via not in ('auto', 'push') then return false; end if;
  update private.profiles set notify_via = p_via where user_id = v_uid;
  return found;
end;
$function$;

create or replace function public.account_time_zone(p_tz text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null or p_tz is null or char_length(p_tz) > 64
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_tz) then
    return false;
  end if;
  update private.profiles set time_zone = p_tz where user_id = v_uid and time_zone is distinct from p_tz;
  return true;
end;
$function$;

-- ما تعرضه «حسابي» في قسم «التذكيرات».
create or replace function public.my_channel()
returns json
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null then return null; end if;
  return json_build_object(
    'channel', private.channel_of(v_uid)->>'channel',
    'telegram', private.telegram_chat_of(v_uid) is not null,
    'devices', (select count(*) from private.push_subscriptions s where s.user_id = v_uid and s.failures < 5),
    'notify_via', coalesce((select p.notify_via from private.profiles p where p.user_id = v_uid), 'auto'));
end;
$function$;

-- ٤. للخادم وحده (الوظائف بمفتاح الخدمة): أجهزة الشخص، ونتيجة كل إرسال إليها.
create or replace function public.push_targets(p_uid uuid)
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(json_agg(json_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
                           order by s.created_at), '[]'::json)
    from private.push_subscriptions s
   where s.user_id = p_uid and s.failures < 5;
$function$;

-- اشتراك انتهى (404 أو 410) يُحذف، والناجح يُصفَّر عدّاد فشله، والفاشل يزيد. خمس مرات فشل
-- متتالية تُخرجه من القناة.
create or replace function public.push_result(p_id uuid, p_ok boolean, p_gone boolean default false)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if p_gone then
    delete from private.push_subscriptions where id = p_id;
  elsif p_ok then
    update private.push_subscriptions set last_ok_at = now(), failures = 0 where id = p_id;
  else
    update private.push_subscriptions set failures = failures + 1 where id = p_id;
  end if;
end;
$function$;

revoke all on function public.push_subscribe from public, anon, authenticated, service_role;
revoke all on function public.push_unsubscribe from public, anon, authenticated, service_role;
revoke all on function public.account_notify_via from public, anon, authenticated, service_role;
revoke all on function public.account_time_zone from public, anon, authenticated, service_role;
revoke all on function public.my_channel from public, anon, authenticated, service_role;
revoke all on function public.push_targets from public, anon, authenticated, service_role;
revoke all on function public.push_result from public, anon, authenticated, service_role;
revoke all on function private.sync_member_names from public, anon, authenticated, service_role;
revoke all on function private.adopt_telegram from public, anon, authenticated, service_role;
grant execute on function public.push_subscribe to authenticated;
grant execute on function public.push_unsubscribe to authenticated;
grant execute on function public.account_notify_via to authenticated;
grant execute on function public.account_time_zone to authenticated;
grant execute on function public.my_channel to authenticated;
grant execute on function public.push_targets to service_role;
grant execute on function public.push_result to service_role;
