-- الملف: الاسم وحده.
-- تاريخ الميلاد والجنس والجنسية والهاتف كانت تُطلب ولا يستعملها شيء، فحُذفت هي وما حُفظ منها.
-- والاسم والكنية صارا حقلًا واحدًا هو الاسم الذي يظهر في الختمات، بالقيمة نفسها التي كانت تظهر.

drop trigger if exists profiles_sync_member_names on private.profiles;

alter table private.profiles add column name text;
update private.profiles set name = left(btrim(regexp_replace(first_name || ' ' || family_name, '\s+', ' ', 'g')), 80);
alter table private.profiles
  alter column name set not null,
  add constraint profiles_name check (char_length(name) between 1 and 80);

alter table private.profiles
  drop column first_name,
  drop column family_name,
  drop column birth_date,
  drop column gender,
  drop column nationality,
  drop column phone;

-- الاسم: دون فراغ في أوله وآخره، والفراغات المتتالية فراغ واحد، ولا محارف تحكّم، وحتى ٨٠ حرفًا.
create or replace function private.account_clean_display_name(p text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
    when p is null then null
    when btrim(p) = '' or btrim(p) ~ '[[:cntrl:]]' then null
    when char_length(btrim(regexp_replace(p, '\s+', ' ', 'g'))) > 80 then null
    else btrim(regexp_replace(p, '\s+', ' ', 'g'))
  end;
$function$;

create or replace function private.account_display_name(p_uid uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select p.name from private.profiles p where p.user_id = p_uid;
$function$;

create or replace function private.sync_member_names()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  update public.members m
     set name = new.name
   where m.user_id = new.user_id
     and not m.name_custom
     and m.name is distinct from new.name;
  return null;
end;
$function$;

create trigger profiles_sync_member_names
  after insert or update of name on private.profiles
  for each row execute function private.sync_member_names();

-- الحساب: الاسم إن وُجد ملف، وإلا الاسم المقترح من Google أو تيليغرام (فيُحفظ دون سؤال).
-- first_name وfamily_name للنسخ القديمة من التطبيق حتى تتحدّث، وتُحذفان مع تنظيف الخطوة ٨.
create or replace function public.account_me()
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_claims jsonb := private.account_claims();
  v_meta jsonb := coalesce(v_claims->'user_metadata', '{}'::jsonb);
  v_name text;
  p private.profiles%rowtype;
begin
  if v_uid is null then return null; end if;
  if not exists (select 1 from auth.users u where u.id = v_uid) then return json_build_object('gone', true); end if;
  perform private.adopt_telegram(v_uid);
  select * into p from private.profiles where user_id = v_uid;
  v_name := coalesce(p.name,
    private.account_clean_display_name(v_meta->>'name'),
    private.account_clean_display_name(v_meta->>'full_name'),
    private.account_clean_display_name(concat_ws(' ', v_meta->>'given_name', v_meta->>'family_name')),
    '');
  return json_build_object(
    'complete', p.user_id is not null,
    'name', v_name,
    'first_name', v_name, 'family_name', '',
    'providers', coalesce(v_claims->'app_metadata'->'providers', '[]'::jsonb));
end;
$function$;

create or replace function public.account_set_profile(p_name text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_name text := private.account_clean_display_name(p_name);
begin
  if v_uid is null or v_name is null then return false; end if;
  insert into private.profiles (user_id, name) values (v_uid, v_name)
    on conflict (user_id) do update set name = excluded.name, updated_at = now();
  return true;
end;
$function$;

-- النسخ القديمة من التطبيق ترسل الحقول الستة: يُحفظ منها الاسم والكنية اسمًا واحدًا، ويُهمل الباقي.
-- تُحذف مع تنظيف الخطوة ٨.
create or replace function public.account_set_profile(
  p_first text, p_family text, p_birth date, p_gender text, p_nationality text, p_phone text)
returns boolean
language sql
security definer
set search_path to ''
as $function$
  select public.account_set_profile(concat_ws(' ', p_first, p_family));
$function$;

drop function if exists private.account_profile_ok(date, text, text, text);
drop function if exists private.account_clean_name(text);

revoke all on function private.account_clean_display_name from public, anon, authenticated, service_role;
revoke all on function public.account_set_profile(text) from public, anon;
grant execute on function public.account_set_profile(text) to authenticated;
