-- الختمات بالحساب، الخطوة ١: أساس القاعدة (إضافة فقط، لا تغيير في الواجهة).
-- الخطة: «خطة الختمات بالحساب» (٣ ديسمبر ٢٠٢٦). الختمة تصير ملك حساب، والعضوية تُربط بحساب،
-- والتذكير يُرسل إلى الشخص بقناته (تيليغرام أو إشعار التطبيق). الجداول التي تحمل التقدّم
-- (juz وreading_history) لا تُمسّ: الالتحاق يكتب user_id في صف العضو، ويبقى mid كما هو.

-- صاحب الختمة ومن يملك العضوية
alter table public.khatmah add column owner_id uuid references auth.users (id) on delete restrict;
alter table public.members add column user_id uuid references auth.users (id) on delete set null;
create unique index members_khatmah_user_key on public.members (khatmah_id, user_id) where user_id is not null;
create index members_user_id_idx on public.members (user_id) where user_id is not null;
create index khatmah_owner_id_idx on public.khatmah (owner_id) where owner_id is not null;

-- صفتان للشخص تسريان على كل ختماته: توقيته (لموعد التذكير بساعته) والقناة التي اختارها
-- إن كانت له القناتان ('auto' = تيليغرام إن وُجد، 'push' = إشعارات التطبيق).
alter table private.profiles
  add column time_zone text,
  add column notify_via text not null default 'auto',
  add constraint profiles_time_zone check (time_zone is null or (char_length(time_zone) <= 64 and time_zone ~ '^[A-Za-z][A-Za-z0-9_+/-]*$')),
  add constraint profiles_notify_via check (notify_via in ('auto', 'push'));

-- اشتراكات إشعارات التطبيق (web push): صف لكل جهاز ومتصفح.
create table private.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  ua text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz,
  failures integer not null default 0,
  constraint push_subscriptions_endpoint_key unique (endpoint),
  constraint push_subscriptions_endpoint check (endpoint ~ '^https://' and char_length(endpoint) <= 1024),
  constraint push_subscriptions_keys check (char_length(p256dh) <= 200 and char_length(auth) <= 100),
  constraint push_subscriptions_ua check (ua is null or char_length(ua) <= 300)
);
create index push_subscriptions_user_id_idx on private.push_subscriptions (user_id);
alter table private.push_subscriptions enable row level security;

-- رقم محادثة تيليغرام للحساب: هو معرّف هويته custom:zad-telegram في Supabase Auth، فلا يُخزَّن مرة ثانية.
create or replace function private.telegram_chat_of(p_uid uuid)
returns bigint
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  return (select i.provider_id::bigint from auth.identities i
           where i.user_id = p_uid and i.provider = 'custom:zad-telegram' and i.provider_id ~ '^-?[0-9]{1,19}$'
           limit 1);
end;
$function$;

-- قناة التذكير للشخص، وهي المكان الوحيد الذي يقرّرها:
--   ١. إشعارات التطبيق إن اختارها وله اشتراك سليم
--   ٢. تيليغرام إن كانت له هوية تيليغرام
--   ٣. إشعارات التطبيق إن كان له اشتراك سليم
--   ٤. لا قناة (null)
create or replace function private.channel_of(p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_chat bigint := private.telegram_chat_of(p_uid);
  v_push boolean := exists (select 1 from private.push_subscriptions s where s.user_id = p_uid and s.failures < 5);
  v_pref text := (select p.notify_via from private.profiles p where p.user_id = p_uid);
begin
  if p_uid is null then return null; end if;
  if v_push and v_pref = 'push' then return jsonb_build_object('channel', 'push'); end if;
  if v_chat is not null then return jsonb_build_object('channel', 'telegram', 'chat', v_chat); end if;
  if v_push then return jsonb_build_object('channel', 'push'); end if;
  return null;
end;
$function$;

-- اسم العضو في الختمة هو اسم حسابه (الاسم والكنية)، ويتبعه حين يتغيّر.
create or replace function private.account_display_name(p_uid uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select left(p.first_name || ' ' || p.family_name, 80) from private.profiles p where p.user_id = p_uid;
$function$;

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
     and m.name is distinct from left(new.first_name || ' ' || new.family_name, 80);
  return null;
end;
$function$;

create trigger profiles_sync_member_names
  after insert or update of first_name, family_name on private.profiles
  for each row execute function private.sync_member_names();

-- يضمّ سجلّ عضو إلى آخر في الختمة نفسها: السجل دون تكرار الجزء في الدورة نفسها، ثم الأجزاء
-- المحجوزة، ثم يحذف العضو الأول (المنطق نفسه في merge_members).
create or replace function private.merge_member_rows(p_khatmah uuid, p_from text, p_into text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_moved integer;
begin
  if p_from = p_into then return 0; end if;
  insert into public.reading_history as existing (khatmah_id, round_no, member_id, juz_number, completed_at)
  select h.khatmah_id, h.round_no, p_into, h.juz_number, h.completed_at
    from public.reading_history h
   where h.khatmah_id = p_khatmah and h.member_id = p_from
  on conflict (khatmah_id, round_no, member_id, juz_number)
  do update set completed_at = least(existing.completed_at, excluded.completed_at);
  delete from public.reading_history where khatmah_id = p_khatmah and member_id = p_from;
  update public.juz set owner_id = p_into where khatmah_id = p_khatmah and owner_id = p_from;
  get diagnostics v_moved = row_count;
  delete from public.members where khatmah_id = p_khatmah and mid = p_from;
  return v_moved;
end;
$function$;

-- الالتحاق بالعضويات القديمة: عضويات تيليغرام (members.tg_chat_id) تصير لحساب صاحب المحادثة،
-- ويصير صاحب الحساب مالك الختمة إن كان منظّمها. إن كان قد انضم إلى الختمة نفسها بحسابه قبل
-- التحاقه، يُضمّ ذلك الصف إلى صفه القديم، فلا يظهر مرتين ولا يضيع شيء. لا تفعل شيئًا إن لم
-- يبقَ ما تلحقه. تعيد عدد العضويات التي التحقت.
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
    select m.khatmah_id, m.mid from public.members m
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
       set user_id = p_uid, name = coalesce(v_name, name)
     where khatmah_id = r.khatmah_id and mid = r.mid;
    update public.khatmah
       set owner_id = p_uid
     where id = r.khatmah_id and organizer_id = r.mid and owner_id is null;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- account_me يُستدعى عند كل دخول، فيلحق بالعضويات القديمة. لم تعد stable لأنها تكتب.
create or replace function public.account_me()
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_claims jsonb := private.account_claims();
  p private.profiles%rowtype;
begin
  if v_uid is null then return null; end if;
  perform private.adopt_telegram(v_uid);
  select * into p from private.profiles where user_id = v_uid;
  return json_build_object(
    'complete', p.user_id is not null,
    'first_name', coalesce(p.first_name, v_claims->'user_metadata'->>'given_name', ''),
    'family_name', coalesce(p.family_name, v_claims->'user_metadata'->>'family_name', ''),
    'birth_date', p.birth_date, 'gender', p.gender, 'nationality', p.nationality, 'phone', p.phone,
    'providers', coalesce(v_claims->'app_metadata'->'providers', '[]'::jsonb));
end;
$function$;

revoke all on function private.telegram_chat_of from public, anon, authenticated, service_role;
revoke all on function private.channel_of from public, anon, authenticated, service_role;
revoke all on function private.account_display_name from public, anon, authenticated, service_role;
revoke all on function private.sync_member_names from public, anon, authenticated, service_role;
revoke all on function private.merge_member_rows from public, anon, authenticated, service_role;
revoke all on function private.adopt_telegram from public, anon, authenticated, service_role;
revoke all on function public.account_me from public, anon, authenticated, service_role;
grant execute on function public.account_me to authenticated;
