-- الختمات بالحساب، الخطوة ٦: ما تحتاجه الواجهة الجديدة من القاعدة.
-- ١. «ختماتي» تعرف معرّف الختمة العام، فتعرف بطاقات «الختمات الجارية» ما انضم إليه صاحب الحساب.
-- ٢. أوامر البوت (كم بقي لي، ومشاركة الختمة) تعرف الشخص من حسابه أيضًا: عضو انضم بحسابه
--    ولم يربط عضويته بتيليغرام يُعرف من هوية تيليغرام في حسابه.
-- ٣. حذف الحساب يُرفض بعبارة واضحة ما دام صاحبه مشرفًا على ختمة.

-- ١
create or replace function public.khatmah_mine()
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(json_agg(json_build_object(
      'code', k.code,
      'publicId', k.id::text,
      'title', k.title,
      'endDate', k.end_date,
      'roundNo', k.round_no,
      'accessType', k.access_type,
      'organizer', k.owner_id = m.user_id,
      'doneCount', (select count(*) from public.juz j where j.khatmah_id = k.id and j.status = 'done'),
      'mine', coalesce((select json_agg(j.number order by j.number) from public.juz j
                         where j.khatmah_id = k.id and j.owner_id = m.mid and j.status = 'taken'), '[]'::json))
      order by m.created_at desc), '[]'::json)
    from public.members m
    join public.khatmah k on k.id = m.khatmah_id
   where m.user_id = private.account_uid() and m.left_at is null;
$function$;

-- ٢. محادثة تيليغرام للعضو: ما ربطه قديمًا، أو هوية تيليغرام في حسابه.
create or replace function private.member_chat(p_tg bigint, p_uid uuid)
returns bigint
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(p_tg, private.telegram_chat_of(p_uid));
$function$;

-- عضوية صاحب محادثة تيليغرام في الختمة.
create or replace function private.mid_by_chat(p_khatmah uuid, p_chat bigint)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select m.mid from public.members m
   where m.khatmah_id = p_khatmah and m.left_at is null
     and (m.tg_chat_id = p_chat
          or m.user_id = (select i.user_id from auth.identities i
                           where i.provider = 'custom:zad-telegram' and i.provider_id = p_chat::text limit 1))
   order by (m.user_id is not null) desc
   limit 1;
$function$;

-- محادثات تيليغرام لأعضاء الختمة (لنشر ما يشاركونه في البوت).
create or replace function private.telegram_chats(p_khatmah uuid)
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(json_agg(json_build_object('chatId', c.chat)), '[]'::json)
    from (select distinct private.member_chat(m.tg_chat_id, m.user_id) as chat
            from public.members m
           where m.khatmah_id = p_khatmah and m.left_at is null) c
   where c.chat is not null;
$function$;

CREATE OR REPLACE FUNCTION public.rest_in(p_chat bigint, p_code text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k_id uuid; v_mid text; n int;
begin
  select id into k_id from khatmah where code = upper(p_code);
  if k_id is null then return json_build_object('ok', false); end if;
  v_mid := private.mid_by_chat(k_id, p_chat);
  if v_mid is null then return json_build_object('ok', false); end if;
  select count(*) into n from juz where khatmah_id = k_id and owner_id = v_mid and status = 'taken';
  return json_build_object('ok', true, 'code', upper(p_code), 'rest', n);
end $function$;

CREATE OR REPLACE FUNCTION public.share_open(p_chat bigint, p_code text, p_juz integer)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k_id uuid; v_mid text;
begin
  select id into k_id from khatmah where code = upper(p_code);
  if k_id is null then return json_build_object('ok', false); end if;
  v_mid := private.mid_by_chat(k_id, p_chat);
  if v_mid is null then return json_build_object('ok', false); end if;
  insert into share_wait (chat_id, khatmah_id, mid, juz)
  values (p_chat, k_id, v_mid, p_juz)
  on conflict (chat_id) do update
     set khatmah_id = excluded.khatmah_id, mid = excluded.mid,
         juz = excluded.juz, draft = null, created_at = now();
  return json_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.share_submit(p_chat bigint)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare w share_wait%rowtype; k khatmah%rowtype;
        org_chat bigint; is_org boolean; pid uuid; n int;
begin
  select * into w from share_wait where chat_id = p_chat;
  if w.chat_id is null or w.draft is null then
    return json_build_object('ok', false, 'why', 'none');
  end if;
  if w.created_at < now() - interval '1 hour' then
    delete from share_wait where chat_id = p_chat;
    return json_build_object('ok', false, 'why', 'expired');
  end if;

  select * into k from khatmah where id = w.khatmah_id;
  is_org := (w.mid = k.organizer_id);
  select private.member_chat(m.tg_chat_id, m.user_id) into org_chat
    from members m where m.khatmah_id = k.id and m.mid = k.organizer_id;
  select count(*) into n from juz where khatmah_id = k.id and owner_id = w.mid and status = 'taken';

  delete from share_wait where chat_id = p_chat;

  if is_org or org_chat is null then
    return json_build_object('ok', true, 'mode', 'publish', 'code', k.code,
                             'title', k.title, 'text', w.draft, 'chats', private.telegram_chats(k.id), 'rest', n);
  end if;

  insert into share_pending (khatmah_id, author_chat, juz, text)
  values (k.id, p_chat, w.juz, w.draft) returning id into pid;
  return json_build_object('ok', true, 'mode', 'review', 'id', pid, 'code', k.code,
                           'title', k.title, 'text', w.draft, 'orgChat', org_chat, 'rest', n);
end $function$;

CREATE OR REPLACE FUNCTION public.share_decide(p_id uuid, p_chat bigint, p_ok boolean)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p share_pending%rowtype; k khatmah%rowtype; n int; a_mid text;
begin
  select * into p from share_pending where id = p_id;
  if p.id is null then return json_build_object('ok', false, 'why', 'gone'); end if;
  select * into k from khatmah where id = p.khatmah_id;
  if private.mid_by_chat(k.id, p_chat) is distinct from k.organizer_id then
    return json_build_object('ok', false, 'why', 'forbidden');
  end if;

  delete from share_pending where id = p_id;
  a_mid := private.mid_by_chat(k.id, p.author_chat);
  select count(*) into n from juz where khatmah_id = k.id and owner_id = a_mid and status = 'taken';

  if not p_ok then
    return json_build_object('ok', true, 'mode', 'reject', 'authorChat', p.author_chat, 'code', k.code, 'rest', n);
  end if;
  return json_build_object('ok', true, 'mode', 'publish', 'title', k.title,
                           'text', p.text, 'chats', private.telegram_chats(k.id), 'code', k.code,
                           'authorChat', p.author_chat, 'rest', n);
end $function$;

-- ٣. للخادم وحده (account-delete): ختمات يملكها الحساب، فلا يُحذف قبل نقل إشرافها أو إنهائها.
create or replace function public.account_owned_khatmahs(p_uid uuid)
returns integer
language sql
stable
security definer
set search_path to ''
as $function$
  select count(*)::int from public.khatmah k where k.owner_id = p_uid;
$function$;

revoke all on function private.member_chat from public, anon, authenticated, service_role;
revoke all on function private.mid_by_chat from public, anon, authenticated, service_role;
revoke all on function private.telegram_chats from public, anon, authenticated, service_role;
revoke all on function public.account_owned_khatmahs from public, anon, authenticated, service_role;
grant execute on function public.account_owned_khatmahs to service_role;
