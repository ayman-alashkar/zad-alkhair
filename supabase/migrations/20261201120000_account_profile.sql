-- الحساب العام: تاريخ الميلاد والجنس والجنسية ورقم الهاتف (قرار أيمن، ٣٠ نوفمبر)، إلزامية عند
-- إنشاء الحساب كالاسم والكنية. الجنسية رمز الدولة (ISO، حرفان)، والهاتف بصيغته الدولية
-- (+رمز الدولة ثم الرقم)، دون تحقق.
-- الحسابات التي أُنشئت قبلها تبقى خاناتها فارغة، ويطلبها التطبيق عند فتح «حسابي».

alter table private.accounts
  add column birth_date date,
  add column gender text,
  add column nationality text,
  add column phone text,
  add constraint accounts_birth_date check (birth_date >= date '1900-01-01'),
  add constraint accounts_gender check (gender in ('m', 'f')),
  add constraint accounts_nationality check (nationality ~ '^[A-Z]{2}$'),
  add constraint accounts_phone check (phone ~ '^\+[1-9][0-9]{6,14}$');

-- البيانات صالحة معًا: ميلاد بين ١٩٠٠ واليوم، وجنس m أو f، وجنسية برمز من حرفين، وهاتف دولي.
create or replace function private.account_profile_ok(p_birth date, p_gender text, p_nationality text, p_phone text)
returns boolean
language sql
stable
set search_path to ''
as $function$
  select p_birth is not null and p_birth between date '1900-01-01' and current_date
     and p_gender in ('m', 'f')
     and p_nationality ~ '^[A-Z]{2}$'
     and p_phone ~ '^\+[1-9][0-9]{6,14}$';
$function$;

-- يحل محل account_tg_finish السابقة: الحساب الجديد يحتاج البيانات كلها، فإن نقص
-- شيء عاد {need_profile, first, family} (الاسم مقترح من تيليغرام).
drop function public.account_tg_finish(text, text, text, text);
create or replace function public.account_tg_finish(
  p_nonce text, p_device text, p_first text default null, p_family text default null,
  p_birth date default null, p_gender text default null, p_nationality text default null,
  p_phone text default null)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r private.account_tg_requests%rowtype;
  v_session json;
  v_known boolean;
begin
  if p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$'
     or p_device is null or p_device = '' or length(p_device) > 200 then
    return json_build_object('ok', false);
  end if;
  select * into r from private.account_tg_requests
   where nonce_hash = encode(extensions.digest(p_nonce, 'sha256'), 'hex') and device = p_device
   for update;
  if r.nonce_hash is null or r.finished_at is not null or r.created_at < now() - interval '15 minutes' then
    return json_build_object('ok', false);
  end if;
  if r.confirmed_at is null then
    return json_build_object('ok', false, 'pending', true);
  end if;
  v_known := exists (select 1 from private.account_identities
                      where provider = 'telegram' and subject = r.tg_chat_id::text);
  if not v_known and not private.account_profile_ok(p_birth, p_gender, p_nationality, p_phone) then
    return json_build_object('ok', false, 'need_profile', true,
      'first', coalesce(r.tg_first, ''), 'family', coalesce(r.tg_last, ''));
  end if;
  v_session := public.account_start_session('telegram', r.tg_chat_id::text, p_first, p_family, p_device);
  if coalesce((v_session->>'need_name')::boolean, false) then
    return json_build_object('ok', false, 'need_profile', true,
      'first', coalesce(r.tg_first, ''), 'family', coalesce(r.tg_last, ''));
  end if;
  if not (v_session->>'ok')::boolean then
    return json_build_object('ok', false);
  end if;
  if (v_session->>'new')::boolean then
    update private.accounts a set birth_date = p_birth, gender = p_gender, nationality = p_nationality, phone = p_phone
      from private.account_identities i
     where i.account_id = a.id and i.provider = 'telegram' and i.subject = r.tg_chat_id::text;
  end if;
  update private.account_tg_requests set finished_at = now() where nonce_hash = r.nonce_hash;
  perform private.attach_device(r.tg_chat_id, p_device);
  insert into public.events (kind, device, code, source)
    values ('account_login', left(md5(p_device), 12), null,
            case when (v_session->>'new')::boolean then 'new' else 'known' end);
  return json_build_object('ok', true, 'token', v_session->>'token', 'new', (v_session->>'new')::boolean,
    'memberships', private.memberships_of(r.tg_chat_id));
end;
$function$;

-- الحساب مع بياناته، و'complete' إن كانت كاملة.
create or replace function public.account_me(p_token text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account uuid := private.account_from_token(p_token);
begin
  if v_account is null then return null; end if;
  return (
    select json_build_object(
      'first_name', a.first_name,
      'family_name', a.family_name,
      'birth_date', a.birth_date,
      'gender', a.gender,
      'nationality', a.nationality,
      'phone', a.phone,
      'complete', private.account_profile_ok(a.birth_date, a.gender, a.nationality, a.phone),
      'created_at', a.created_at,
      'providers', coalesce((select json_agg(i.provider order by i.provider)
                               from private.account_identities i where i.account_id = a.id), '[]'::json))
      from private.accounts a where a.id = v_account);
end;
$function$;

-- تعديل البيانات كلها معًا: كلها إلزامية.
create or replace function public.account_set_profile(
  p_token text, p_first text, p_family text, p_birth date, p_gender text, p_nationality text, p_phone text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account uuid := private.account_from_token(p_token);
  v_first text := private.account_clean_name(p_first);
  v_family text := private.account_clean_name(p_family);
begin
  if v_account is null or v_first is null or v_family is null
     or not private.account_profile_ok(p_birth, p_gender, p_nationality, p_phone) then
    return false;
  end if;
  update private.accounts
     set first_name = v_first, family_name = v_family, birth_date = p_birth, gender = p_gender,
         nationality = p_nationality, phone = p_phone
   where id = v_account;
  return true;
end;
$function$;

revoke all on function private.account_profile_ok from public, anon, authenticated, service_role;
revoke all on function public.account_tg_finish from public, anon, authenticated, service_role;
revoke all on function public.account_set_profile from public, anon, authenticated, service_role;
grant execute on function public.account_tg_finish to anon, authenticated, service_role;
grant execute on function public.account_set_profile to anon, authenticated, service_role;
