-- الحساب العام (المرحلة ٣، الخطوة ٢): الدخول إلى الحساب بتيليغرام.
-- المسار مثل «ادخل عبر تيليغرام» في الختمات: المتصفح يطلب رمزًا، فيفتح البوت بـ
-- /start acct_<رمز>، ويضغط صاحب تيليغرام زر التأكيد، ثم يسأل المتصفح حتى يجد التأكيد
-- فينال جلسة حساب. الفرق أن من ليس في أي ختمة يدخل أيضًا، وأن الحساب الجديد يُسأل
-- الاسم والكنية (مقترحين من اسمه في تيليغرام) قبل إنشائه.
--
-- ونهاية دخول الختمات بتيليغرام (finish_tg_login) تعطي جلسة حساب أيضًا إن كان لصاحب
-- تيليغرام حساب، فلا يدخل مرتين. روابط الدخول في رسائل البوت لا تفعل ذلك: تُستعمل
-- أكثر من مرة وقد تُعاد توجيهها، والحساب يحمل بيانات أكثر من الختمات.

create table private.account_tg_requests (
  nonce_hash text primary key,
  device text not null,
  created_at timestamptz not null default now(),
  tg_chat_id bigint,
  tg_first text,
  tg_last text,
  confirmed_at timestamptz,
  finished_at timestamptz
);
create index account_tg_requests_device on private.account_tg_requests (device, created_at);
alter table private.account_tg_requests enable row level security;

-- طلب من المتصفح: رمز صالح ربع ساعة، وحتى عشرة طلبات في الساعة لكل جهاز.
create or replace function public.account_tg_start(p_device text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_nonce text;
begin
  if p_device is null or p_device = '' or length(p_device) > 200 then return null; end if;
  delete from private.account_tg_requests where created_at < now() - interval '1 day';
  if (select count(*) from private.account_tg_requests
       where device = p_device and created_at > now() - interval '1 hour') >= 10 then
    return null;
  end if;
  v_nonce := encode(extensions.gen_random_bytes(16), 'hex');
  insert into private.account_tg_requests (nonce_hash, device)
    values (encode(extensions.digest(v_nonce, 'sha256'), 'hex'), p_device);
  return v_nonce;
end;
$function$;

-- البوت: p_confirm=false عند /start ليعرف أيعرض زر التأكيد أم «انتهى الطلب»، وtrue عند
-- الضغط عليه. يعود باسم الحساب إن وُجد، ليقول البوت باسم من سيدخل.
create or replace function public.account_tg_confirm(
  p_nonce text, p_chat bigint, p_first text, p_last text, p_confirm boolean default true)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r private.account_tg_requests%rowtype;
  v_name text;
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
  select a.first_name || ' ' || a.family_name into v_name
    from private.account_identities i join private.accounts a on a.id = i.account_id
   where i.provider = 'telegram' and i.subject = p_chat::text;
  if p_confirm then
    update private.account_tg_requests
       set tg_chat_id = p_chat, confirmed_at = coalesce(confirmed_at, now()),
           tg_first = left(btrim(p_first), 40), tg_last = left(btrim(p_last), 40)
     where nonce_hash = r.nonce_hash;
  end if;
  return json_build_object('ok', true, 'name', v_name);
end;
$function$;

-- المتصفح يسأل: {pending} قبل التأكيد؛ {need_name, first, family} لحساب جديد دون اسم
-- (المقترح من تيليغرام)؛ {ok, token, memberships} بعده، ويُضاف الجهاز إلى ختمات صاحبه
-- كما في دخول الختمات. الطلب لا يُستهلك حتى تُنشأ الجلسة.
create or replace function public.account_tg_finish(
  p_nonce text, p_device text, p_first text default null, p_family text default null)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r private.account_tg_requests%rowtype;
  v_session json;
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
  v_session := public.account_start_session('telegram', r.tg_chat_id::text, p_first, p_family, p_device);
  if coalesce((v_session->>'need_name')::boolean, false) then
    return json_build_object('ok', false, 'need_name', true,
      'first', coalesce(r.tg_first, ''), 'family', coalesce(r.tg_last, ''));
  end if;
  if not (v_session->>'ok')::boolean then
    return json_build_object('ok', false);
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

-- دخول الختمات بتيليغرام: كما كان، ويُضاف 'account' (رمز جلسة) إن كان لصاحبه حساب.
CREATE OR REPLACE FUNCTION public.finish_tg_login(p_nonce text, p_device text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r private.tg_login_requests%rowtype;
  v_added integer := 0;
  v_session json;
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
  if exists (select 1 from private.account_identities
              where provider = 'telegram' and subject = r.tg_chat_id::text) then
    v_session := public.account_start_session('telegram', r.tg_chat_id::text, null, null, p_device);
  end if;
  return json_build_object('ok', true, 'memberships', private.memberships_of(r.tg_chat_id),
    'account', v_session->>'token');
end;
$function$;

revoke all on function public.account_tg_start from public, anon, authenticated, service_role;
revoke all on function public.account_tg_confirm from public, anon, authenticated, service_role;
revoke all on function public.account_tg_finish from public, anon, authenticated, service_role;
grant execute on function public.account_tg_start to anon, authenticated, service_role;
grant execute on function public.account_tg_confirm to service_role;
grant execute on function public.account_tg_finish to anon, authenticated, service_role;
