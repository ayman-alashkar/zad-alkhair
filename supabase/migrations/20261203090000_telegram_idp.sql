-- دخول تيليغرام إلى Supabase Auth بزر البوت (الحل المختلط، قرار أيمن ٣ ديسمبر).
-- الوظيفة telegram-idp مزوّد هوية صغير (OIDC): بعد تأكيد الدخول في البوت (account_tg_start
-- وaccount_tg_confirm كما هما) تصدر رمز هوية موقّعًا فيه رقم المحادثة الحقيقي، فيقبله Supabase
-- Auth (custom:zad-telegram) وينشئ الحساب والجلسة. هذه الدوال للوظيفة وحدها (service_role).

-- مفتاح التوقيع: تولّده الوظيفة أول مرة وتحفظه هنا؛ والعام منه يُنشر في /jwks.
create table private.idp_keys (
  kid text primary key,
  private_jwk jsonb not null,
  public_jwk jsonb not null,
  created_at timestamptz not null default now()
);
alter table private.idp_keys enable row level security;

create or replace function public.idp_key_current()
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select json_build_object('kid', kid, 'private', private_jwk, 'public', public_jwk)
    from private.idp_keys order by created_at desc limit 1;
$function$;

create or replace function public.idp_keys_public()
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(json_agg(public_jwk order by created_at desc), '[]'::json) from private.idp_keys;
$function$;

-- يُضاف المفتاح الأول فقط؛ إن سبقته نسخة أخرى من الوظيفة يعود المفتاح الموجود.
create or replace function public.idp_key_add(p_kid text, p_private jsonb, p_public jsonb)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not exists (select 1 from private.idp_keys) then
    insert into private.idp_keys (kid, private_jwk, public_jwk) values (p_kid, p_private, p_public)
      on conflict do nothing;
  end if;
  return public.idp_key_current();
end;
$function$;

-- نهاية دخول تيليغرام للحساب: {pending} قبل التأكيد، ثم مرة واحدة {ok, chat, first, last,
-- memberships}، ويُضاف الجهاز إلى ختمات صاحبه كما في دخول الختمات.
create or replace function public.account_tg_claim(p_nonce text, p_device text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r private.account_tg_requests%rowtype;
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
  update private.account_tg_requests set finished_at = now() where nonce_hash = r.nonce_hash;
  perform private.attach_device(r.tg_chat_id, p_device);
  insert into public.events (kind, device, code, source)
    values ('account_login', left(md5(p_device), 12), null, 'supabase');
  return json_build_object('ok', true, 'chat', r.tg_chat_id, 'first', r.tg_first, 'last', r.tg_last,
    'memberships', private.memberships_of(r.tg_chat_id));
end;
$function$;

revoke all on function public.idp_key_current from public, anon, authenticated, service_role;
revoke all on function public.idp_keys_public from public, anon, authenticated, service_role;
revoke all on function public.idp_key_add from public, anon, authenticated, service_role;
revoke all on function public.account_tg_claim from public, anon, authenticated, service_role;
grant execute on function public.idp_key_current to service_role;
grant execute on function public.idp_keys_public to service_role;
grant execute on function public.idp_key_add to service_role;
grant execute on function public.account_tg_claim to service_role;
