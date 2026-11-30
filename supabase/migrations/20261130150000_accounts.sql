-- الحساب العام (المرحلة ٣، الخطوة ١): حساب واحد للتطبيق كله، يُدخل بتيليغرام أو Google،
-- وغرضه المزامنة فقط. الضيف يبقى كما هو، والختمات لا تتغيّر في هذه الخطوة.
-- الخطة: مستند «زاد الخير — المرحلة الثالثة: الحساب العام».
--
-- الجهاز يحفظ رمز جلسة عشوائيًا، والقاعدة تحفظ بصمته (sha256) فقط، كروابط الدخول.
-- كل الدوال تأخذ الرمز وترفض الملغى والمجهول. الجداول في private لا يصلها المتصفح.

create table private.accounts (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  family_name text not null,
  created_at timestamptz not null default now(),
  constraint accounts_first_name check (char_length(first_name) between 1 and 40),
  constraint accounts_family_name check (char_length(family_name) between 1 and 40)
);

-- طريقة دخول: المزوّد ومعرّف الشخص عنده. تيليغرام: معرّف المحادثة (tg_chat_id نفسه في
-- الختمات). Google: sub من رمز الهوية، لا البريد (قد يتغيّر)، ولا يُحفظ البريد أصلًا.
create table private.account_identities (
  provider text not null,
  subject text not null,
  account_id uuid not null references private.accounts (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint account_identities_pkey primary key (provider, subject),
  constraint account_identities_one_per_provider unique (account_id, provider),
  constraint account_identities_provider check (provider in ('telegram', 'google')),
  constraint account_identities_subject check (char_length(subject) between 1 and 255)
);

create table private.account_sessions (
  token_hash text primary key,
  account_id uuid not null references private.accounts (id) on delete cascade,
  device text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index account_sessions_account on private.account_sessions (account_id);

-- ما يُزامَن: صف لكل مفتاح في كل حساب. القائمة مغلقة؛ مفتاح جديد يحتاج ترحيلًا.
-- updated_at وقت الخادم عند الكتابة، والعميل يرسل ما رآه آخر مرة (base) فيُكشف التعارض.
create table private.account_data (
  account_id uuid not null references private.accounts (id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  constraint account_data_pkey primary key (account_id, key),
  constraint account_data_key check (key in (
    'reading.position', 'reading.juz-progress',
    'bookmarks.pages', 'bookmarks.ayahs',
    'hafiz.words',
    'listen.favorites', 'listen.last',
    'prefs.reader', 'prefs.prayer')),
  constraint account_data_size check (octet_length(value::text) <= 524288)
);

alter table private.accounts enable row level security;
alter table private.account_identities enable row level security;
alter table private.account_sessions enable row level security;
alter table private.account_data enable row level security;

-- ---------------------------------------------------------------------------
-- مساعدات داخلية

-- الاسم والكنية: يُقصّ الفراغ، ويُرفض الفارغ والطويل وما فيه محارف تحكّم.
create or replace function private.account_clean_name(p text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
    when p is null then null
    when btrim(p) = '' or char_length(btrim(p)) > 40 or btrim(p) ~ '[[:cntrl:]]' then null
    else btrim(regexp_replace(p, '\s+', ' ', 'g'))
  end;
$function$;

-- الحساب صاحب الرمز، أو null. يحدّث «آخر ظهور» مرة في الساعة على الأكثر.
create or replace function private.account_from_token(p_token text)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_hash text;
  v_account uuid;
  v_seen timestamptz;
begin
  if p_token is null or length(p_token) not between 32 and 128 then return null; end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select account_id, last_seen_at into v_account, v_seen
    from private.account_sessions
   where token_hash = v_hash and revoked_at is null;
  if v_account is null then return null; end if;
  if v_seen < now() - interval '1 hour' then
    update private.account_sessions set last_seen_at = now() where token_hash = v_hash;
  end if;
  return v_account;
end;
$function$;

-- ---------------------------------------------------------------------------
-- إنشاء الجلسة: تستدعيه مسارات الدخول على الخادم وحدها (وظيفة Google، ونهاية دخول
-- تيليغرام)، لا المتصفح. هوية معروفة ← جلسة لحسابها. هوية جديدة ← حساب جديد،
-- ويلزمه الاسم والكنية؛ دونهما يعود {ok:false, need_name:true} ليسألهما التطبيق.
create or replace function public.account_start_session(
  p_provider text, p_subject text, p_first text, p_family text, p_device text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account uuid;
  v_first text := private.account_clean_name(p_first);
  v_family text := private.account_clean_name(p_family);
  v_token text;
  v_new boolean := false;
begin
  if p_provider not in ('telegram', 'google') or p_subject is null
     or char_length(p_subject) not between 1 and 255 then
    return json_build_object('ok', false, 'error', 'bad_identity');
  end if;
  select account_id into v_account from private.account_identities
   where provider = p_provider and subject = p_subject;
  if v_account is null then
    if v_first is null or v_family is null then
      return json_build_object('ok', false, 'need_name', true);
    end if;
    insert into private.accounts (first_name, family_name) values (v_first, v_family)
      returning id into v_account;
    insert into private.account_identities (provider, subject, account_id)
      values (p_provider, p_subject, v_account);
    v_new := true;
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.account_sessions (token_hash, account_id, device)
    values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_account, left(p_device, 200));
  return json_build_object('ok', true, 'token', v_token, 'new', v_new);
end;
$function$;

-- ---------------------------------------------------------------------------
-- دوال المتصفح: كلها بالرمز.

-- الحساب: الاسم والكنية وطرق الدخول. null إن كان الرمز ملغى أو مجهولًا.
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
      'created_at', a.created_at,
      'providers', coalesce((select json_agg(i.provider order by i.provider)
                               from private.account_identities i where i.account_id = a.id), '[]'::json))
      from private.accounts a where a.id = v_account);
end;
$function$;

create or replace function public.account_set_name(p_token text, p_first text, p_family text)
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
  if v_account is null or v_first is null or v_family is null then return false; end if;
  update private.accounts set first_name = v_first, family_name = v_family where id = v_account;
  return true;
end;
$function$;

-- السحب: ما تغيّر بعد p_since (كل شيء إن كان null)، ووقت الخادم ليُرسل في السحب التالي.
-- يتداخل مع السحب السابق دقيقتين: كتابة بدأت قبل now ولم تُثبَّت بعد لا تضيع، والدمج
-- عند العميل لا يتأثر بتكرار ما وصله.
create or replace function public.account_pull(p_token text, p_since timestamptz default null)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account uuid := private.account_from_token(p_token);
begin
  if v_account is null then return null; end if;
  return json_build_object(
    'now', now(),
    'items', coalesce((select json_agg(json_build_object('key', d.key, 'value', d.value, 'updated_at', d.updated_at) order by d.key)
                         from private.account_data d
                        where d.account_id = v_account and (p_since is null or d.updated_at > p_since - interval '2 minutes')), '[]'::json));
end;
$function$;

-- الدفع: p_items = [{key, value, base}]؛ base = updated_at الذي رآه العميل (null لمفتاح جديد عليه).
-- يُكتب المفتاح إن لم يتغيّر على الخادم بعد base، وإلا يعود {conflict:true} بقيمة الخادم،
-- فيدمج العميل ويعيد الدفع. حتى ٢٠ مفتاحًا في الطلب.
create or replace function public.account_push(p_token text, p_items jsonb)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account uuid := private.account_from_token(p_token);
  v_item jsonb;
  v_key text;
  v_base timestamptz;
  v_row private.account_data;
  v_out jsonb := '[]'::jsonb;
begin
  if v_account is null then return null; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    return json_build_object('ok', false, 'error', 'bad_items');
  end if;
  -- الطلب كله أو لا شيء: مفتاح خارج القائمة أو قيمة كبيرة يلغي كتابات الطلب كلها.
  begin
    for v_item in select * from jsonb_array_elements(p_items) loop
      v_key := v_item->>'key';
      if v_key is null or not (v_item ? 'value') then
        raise check_violation;
      end if;
      v_base := nullif(v_item->>'base', '')::timestamptz;
      select * into v_row from private.account_data where account_id = v_account and key = v_key for update;
      if found and (v_base is null or v_row.updated_at > v_base) then
        v_out := v_out || jsonb_build_object('key', v_key, 'conflict', true, 'value', v_row.value, 'updated_at', v_row.updated_at);
        continue;
      end if;
      insert into private.account_data (account_id, key, value, updated_at)
        values (v_account, v_key, v_item->'value', clock_timestamp())
        on conflict (account_id, key) do update set value = excluded.value, updated_at = excluded.updated_at
        returning * into v_row;
      v_out := v_out || jsonb_build_object('key', v_key, 'updated_at', v_row.updated_at);
    end loop;
  exception when check_violation or invalid_datetime_format or datetime_field_overflow then
    return json_build_object('ok', false, 'error', 'bad_items', 'key', v_key);
  end;
  return json_build_object('ok', true, 'items', v_out);
end;
$function$;

-- الخروج من هذا الجهاز، أو من كل الأجهزة (p_everywhere).
create or replace function public.account_sign_out(p_token text, p_everywhere boolean default false)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account uuid := private.account_from_token(p_token);
begin
  if v_account is null then return false; end if;
  if p_everywhere then
    update private.account_sessions set revoked_at = now() where account_id = v_account and revoked_at is null;
  else
    update private.account_sessions set revoked_at = now()
     where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  end if;
  return true;
end;
$function$;

-- حذف الحساب: الحساب وهوياته وجلساته وبياناته (on delete cascade). الختمات لا تُمسّ.
create or replace function public.account_delete(p_token text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_account uuid := private.account_from_token(p_token);
begin
  if v_account is null then return false; end if;
  delete from private.accounts where id = v_account;
  return true;
end;
$function$;

revoke all on function private.account_clean_name from public, anon, authenticated, service_role;
revoke all on function private.account_from_token from public, anon, authenticated, service_role;
revoke all on function public.account_start_session from public, anon, authenticated, service_role;
revoke all on function public.account_me from public, anon, authenticated, service_role;
revoke all on function public.account_set_name from public, anon, authenticated, service_role;
revoke all on function public.account_pull from public, anon, authenticated, service_role;
revoke all on function public.account_push from public, anon, authenticated, service_role;
revoke all on function public.account_sign_out from public, anon, authenticated, service_role;
revoke all on function public.account_delete from public, anon, authenticated, service_role;
grant execute on function public.account_start_session to service_role;
grant execute on function public.account_me to anon, authenticated, service_role;
grant execute on function public.account_set_name to anon, authenticated, service_role;
grant execute on function public.account_pull to anon, authenticated, service_role;
grant execute on function public.account_push to anon, authenticated, service_role;
grant execute on function public.account_sign_out to anon, authenticated, service_role;
grant execute on function public.account_delete to anon, authenticated, service_role;
