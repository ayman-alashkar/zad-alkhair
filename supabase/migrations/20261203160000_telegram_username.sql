-- معرّف تيليغرام (@username) في «طرق الدخول» بـ«حسابي»: يحفظه تأكيد البوت مع الاسم، وتضعه
-- الوظيفة telegram-idp في رمز الهوية (preferred_username)، فيحفظه Supabase مع الهوية.
alter table private.account_tg_requests add column tg_username text;

drop function public.account_tg_confirm(text, bigint, text, text, boolean);
create or replace function public.account_tg_confirm(
  p_nonce text, p_chat bigint, p_first text, p_last text, p_confirm boolean default true, p_username text default null)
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
           tg_first = left(btrim(p_first), 40), tg_last = left(btrim(p_last), 40),
           tg_username = case when p_username ~ '^[A-Za-z0-9_]{4,32}$' then p_username end
     where nonce_hash = r.nonce_hash;
  end if;
  return json_build_object('ok', true, 'name', null);
end;
$function$;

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
    'username', r.tg_username, 'memberships', private.memberships_of(r.tg_chat_id));
end;
$function$;

revoke all on function public.account_tg_confirm from public, anon, authenticated, service_role;
grant execute on function public.account_tg_confirm to service_role;
