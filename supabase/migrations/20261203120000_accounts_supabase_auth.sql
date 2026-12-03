-- الحساب العام على Supabase Auth (الحل المختلط، قرار أيمن ٣ ديسمبر).
-- الهوية والجلسات صارت لـSupabase Auth: تيليغرام بزر البوت عبر telegram-idp
-- (custom:zad-telegram)، وGoogle والبريد لاحقًا. ويبقى لنا هنا ملف الحساب (الاسم والكنية
-- والبيانات الشخصية) والبيانات المزامنة، مربوطة بمستخدم Supabase (auth.users).
-- نظام الجلسات الخاص السابق يُحذف بجداوله وحساباته التجريبية (لم يُعلن للمستخدمين).
-- ومسار تيليغرام نفسه (account_tg_start وaccount_tg_confirm وaccount_tg_claim) باقٍ.

drop function if exists public.account_tg_finish(text, text, text, text, date, text, text, text);
drop function if exists public.account_start_session(text, text, text, text, text);
drop function if exists public.account_me(text);
drop function if exists public.account_set_name(text, text, text);
drop function if exists public.account_set_profile(text, text, text, date, text, text, text);
drop function if exists public.account_pull(text, timestamptz);
drop function if exists public.account_push(text, jsonb);
drop function if exists public.account_sign_out(text, boolean);
drop function if exists public.account_delete(text);
drop function if exists private.account_from_token(text);
drop table private.account_data;
drop table private.account_sessions;
drop table private.account_identities;
drop table private.accounts;

-- دخول الختمات بتيليغرام يعود كما كان قبل الحساب الخاص: لا رمز حساب في نتيجته.
CREATE OR REPLACE FUNCTION public.finish_tg_login(p_nonce text, p_device text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r private.tg_login_requests%rowtype;
  v_added integer := 0;
begin
  if p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$'
     or p_device is null or p_device = '' or length(p_device) > 200 then
    return json_build_object('ok', false);
  end if;
  select * into r
    from private.tg_login_requests
   where nonce_hash = encode(extensions.digest(p_nonce, 'sha256'), 'hex')
     and device = p_device
   for update;
  if r.nonce_hash is null or r.finished_at is not null
     or r.created_at < now() - interval '15 minutes' then
    return json_build_object('ok', false);
  end if;
  if r.confirmed_at is null then
    return json_build_object('ok', false, 'pending', true);
  end if;
  update private.tg_login_requests set finished_at = now() where nonce_hash = r.nonce_hash;
  v_added := private.attach_device(r.tg_chat_id, p_device);
  insert into public.events (kind, device, code, source)
  values ('tg_login', left(md5(p_device), 12), r.code,
          case when v_added > 0 then 'new' else 'known' end);
  return json_build_object('ok', true, 'memberships', private.memberships_of(r.tg_chat_id));
end;
$function$;

-- تأكيد البوت: كما كان، دون اسم الحساب الخاص في الرسالة (كان يُقرأ من جداوله المحذوفة).
create or replace function public.account_tg_confirm(
  p_nonce text, p_chat bigint, p_first text, p_last text, p_confirm boolean default true)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r private.account_tg_requests%rowtype;
begin
  if p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$' or p_chat is null then
    return json_build_object('ok', false);
  end if;
  select * into r from private.account_tg_requests
   where nonce_hash = encode(extensions.digest(p_nonce, 'sha256'), 'hex')
   for update;
  if r.nonce_hash is null or r.finished_at is not null or r.created_at < now() - interval '15 minutes'
     or (r.confirmed_at is not null and r.tg_chat_id is distinct from p_chat) then
    return json_build_object('ok', false);
  end if;
  if p_confirm then
    update private.account_tg_requests
       set tg_chat_id = p_chat, confirmed_at = coalesce(confirmed_at, now()),
           tg_first = left(btrim(p_first), 40), tg_last = left(btrim(p_last), 40)
     where nonce_hash = r.nonce_hash;
  end if;
  return json_build_object('ok', true, 'name', null);
end;
$function$;

-- ملف الحساب: صف لكل مستخدم Supabase. البيانات الشخصية إلزامية في التطبيق، ولا يقرؤها
-- إلا صاحبها (account_me)؛ للإحصاء العام والتواصل عند الحاجة.
create table private.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null,
  family_name text not null,
  birth_date date not null,
  gender text not null,
  nationality text not null,
  phone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_first_name check (char_length(first_name) between 1 and 40),
  constraint profiles_family_name check (char_length(family_name) between 1 and 40),
  constraint profiles_birth_date check (birth_date >= date '1900-01-01'),
  constraint profiles_gender check (gender in ('m', 'f')),
  constraint profiles_nationality check (nationality ~ '^[A-Z]{2}$'),
  constraint profiles_phone check (phone ~ '^\+[1-9][0-9]{6,14}$')
);

create table private.account_data (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  constraint account_data_pkey primary key (user_id, key),
  constraint account_data_key check (key in (
    'reading.position', 'reading.juz-progress', 'reading.recent',
    'bookmarks.pages', 'bookmarks.ayahs',
    'hafiz.words',
    'listen.favorites', 'listen.last',
    'prefs.reader', 'prefs.prayer')),
  constraint account_data_size check (octet_length(value::text) <= 524288)
);
alter table private.profiles enable row level security;
alter table private.account_data enable row level security;

-- المستخدم الحالي ومطالبات جلسته، من رمز Supabase الذي يرسله المتصفح.
create or replace function private.account_claims()
returns jsonb
language sql
stable
set search_path to ''
as $function$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$function$;
create or replace function private.account_uid()
returns uuid
language sql
stable
set search_path to ''
as $function$
  select case when private.account_claims()->>'role' = 'authenticated'
              then nullif(private.account_claims()->>'sub', '')::uuid end;
$function$;

-- الحساب: الملف إن وُجد، وطرق الدخول، و'complete'. دون ملف (حساب جديد) يعود الاسم المقترح
-- من مزوّد الدخول. null لغير الداخل.
create or replace function public.account_me()
returns json
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_claims jsonb := private.account_claims();
  p private.profiles%rowtype;
begin
  if v_uid is null then return null; end if;
  select * into p from private.profiles where user_id = v_uid;
  return json_build_object(
    'complete', p.user_id is not null,
    'first_name', coalesce(p.first_name, v_claims->'user_metadata'->>'given_name', ''),
    'family_name', coalesce(p.family_name, v_claims->'user_metadata'->>'family_name', ''),
    'birth_date', p.birth_date, 'gender', p.gender, 'nationality', p.nationality, 'phone', p.phone,
    'providers', coalesce(v_claims->'app_metadata'->'providers', '[]'::jsonb));
end;
$function$;

create or replace function public.account_set_profile(
  p_first text, p_family text, p_birth date, p_gender text, p_nationality text, p_phone text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_first text := private.account_clean_name(p_first);
  v_family text := private.account_clean_name(p_family);
begin
  if v_uid is null or v_first is null or v_family is null
     or not private.account_profile_ok(p_birth, p_gender, p_nationality, p_phone) then
    return false;
  end if;
  insert into private.profiles (user_id, first_name, family_name, birth_date, gender, nationality, phone)
    values (v_uid, v_first, v_family, p_birth, p_gender, p_nationality, p_phone)
    on conflict (user_id) do update set first_name = excluded.first_name, family_name = excluded.family_name,
      birth_date = excluded.birth_date, gender = excluded.gender, nationality = excluded.nationality,
      phone = excluded.phone, updated_at = now();
  return true;
end;
$function$;

-- السحب والدفع كما كانا (تداخل دقيقتين، وكشف التعارض بـbase، والطلب كله أو لا شيء)،
-- بالمستخدم الحالي بدل رمز الجلسة الخاص.
create or replace function public.account_pull(p_since timestamptz default null)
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
    'now', now(),
    'items', coalesce((select json_agg(json_build_object('key', d.key, 'value', d.value, 'updated_at', d.updated_at) order by d.key)
                         from private.account_data d
                        where d.user_id = v_uid and (p_since is null or d.updated_at > p_since - interval '2 minutes')), '[]'::json));
end;
$function$;

create or replace function public.account_push(p_items jsonb)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_item jsonb;
  v_key text;
  v_base timestamptz;
  v_row private.account_data;
  v_out jsonb := '[]'::jsonb;
begin
  if v_uid is null then return null; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    return json_build_object('ok', false, 'error', 'bad_items');
  end if;
  begin
    for v_item in select * from jsonb_array_elements(p_items) loop
      v_key := v_item->>'key';
      if v_key is null or not (v_item ? 'value') then
        raise check_violation;
      end if;
      v_base := nullif(v_item->>'base', '')::timestamptz;
      select * into v_row from private.account_data where user_id = v_uid and key = v_key for update;
      if found and (v_base is null or v_row.updated_at > v_base) then
        v_out := v_out || jsonb_build_object('key', v_key, 'conflict', true, 'value', v_row.value, 'updated_at', v_row.updated_at);
        continue;
      end if;
      insert into private.account_data (user_id, key, value, updated_at)
        values (v_uid, v_key, v_item->'value', clock_timestamp())
        on conflict (user_id, key) do update set value = excluded.value, updated_at = excluded.updated_at
        returning * into v_row;
      v_out := v_out || jsonb_build_object('key', v_key, 'updated_at', v_row.updated_at);
    end loop;
  exception when check_violation or invalid_datetime_format or datetime_field_overflow then
    return json_build_object('ok', false, 'error', 'bad_items', 'key', v_key);
  end;
  return json_build_object('ok', true, 'items', v_out);
end;
$function$;

revoke all on function private.account_claims from public, anon, authenticated, service_role;
revoke all on function private.account_uid from public, anon, authenticated, service_role;
revoke all on function public.account_me from public, anon, authenticated, service_role;
revoke all on function public.account_set_profile from public, anon, authenticated, service_role;
revoke all on function public.account_pull from public, anon, authenticated, service_role;
revoke all on function public.account_push from public, anon, authenticated, service_role;
grant execute on function public.account_me to authenticated;
grant execute on function public.account_set_profile to authenticated;
grant execute on function public.account_pull to authenticated;
grant execute on function public.account_push to authenticated;
