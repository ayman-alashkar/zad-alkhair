-- صفحة الإشعارات: نسخة من كل إشعار يصل صاحب حساب، أيًّا كانت قناته (تيليغرام أو إشعارات التطبيق)،
-- بنصّه الكامل، فيجده في «حسابي» ← «الإشعارات» ولو مسحه من شريط الهاتف.
-- النمط المعروف (GitHub وSlack): غير المقروء مميَّز، وتذكير الختمة الجديد يحلّ محل تذكيرها الذي
-- لم يُقرأ بعد فلا تتكدّس التذكيرات، وما مضى عليه ٣٠ يومًا يُحذف.

create table private.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  code text,
  khatmah_title text,
  title text not null,
  body text not null default '',
  replace_key text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint notifications_kind check (kind in ('reminder', 'message', 'done_khatmah', 'new_round', 'ended', 'share')),
  constraint notifications_lengths check (char_length(title) <= 200 and char_length(body) <= 4000
    and (code is null or char_length(code) <= 8) and (khatmah_title is null or char_length(khatmah_title) <= 120)
    and (replace_key is null or char_length(replace_key) <= 120))
);
create index notifications_user_created_idx on private.notifications (user_id, created_at desc);
-- إشعار واحد غير مقروء لكل مفتاح: إعادة إرسال الإشعار نفسه لا تكرّره، وتذكير الختمة الجديد يحلّ محل القديم.
create unique index notifications_unread_key on private.notifications (user_id, replace_key)
  where read_at is null and replace_key is not null;
alter table private.notifications enable row level security;

-- للخادم وحده: يضيف الإشعار (أو يحدّث غير المقروء الذي له المفتاح نفسه) ويعيد معرّفه، فيحمله إشعار
-- التطبيق ليفتح صفحة الإشعارات عليه.
create or replace function public.inbox_add(p_uid uuid, p_kind text, p_code text, p_title text, p_body text, p_key text default null)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_ktitle text := (select k.title from public.khatmah k where k.code = upper(p_code));
begin
  if p_uid is null or coalesce(trim(p_title), '') = '' then return null; end if;
  delete from private.notifications n where n.user_id = p_uid and n.created_at < now() - interval '30 days';
  if p_key is not null then
    update private.notifications n
       set title = left(p_title, 200), body = left(coalesce(p_body, ''), 4000), created_at = now(), khatmah_title = coalesce(v_ktitle, n.khatmah_title)
     where n.user_id = p_uid and n.replace_key = p_key and n.read_at is null
    returning n.id into v_id;
    if v_id is not null then return v_id; end if;
  end if;
  insert into private.notifications (user_id, kind, code, khatmah_title, title, body, replace_key)
  values (p_uid, p_kind, upper(p_code), left(v_ktitle, 120), left(p_title, 200), left(coalesce(p_body, ''), 4000), left(p_key, 120))
  returning id into v_id;
  return v_id;
end;
$function$;

-- للخادم وحده (البوت): خاطرة نُشرت في الختمة تصل صفحات إشعارات أعضائها بحساباتهم، إلا كاتبها.
create or replace function public.inbox_share(p_code text, p_author_chat bigint, p_title text, p_body text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  k public.khatmah%rowtype;
  v_author text;
  r record;
  v_count integer := 0;
begin
  select * into k from public.khatmah where code = upper(p_code);
  if k.id is null then return 0; end if;
  v_author := private.mid_by_chat(k.id, p_author_chat);
  for r in select m.user_id from public.members m
            where m.khatmah_id = k.id and m.left_at is null and m.user_id is not null and m.mid is distinct from v_author
  loop
    perform public.inbox_add(r.user_id, 'share', k.code, p_title, p_body, null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- للمتصفح: أحدث الإشعارات (خمسون، وما قبل p_before للمزيد) وعدد غير المقروء.
create or replace function public.inbox_list(p_before timestamptz default null)
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select json_build_object(
    'unread', (select count(*) from private.notifications n where n.user_id = private.account_uid() and n.read_at is null),
    'items', coalesce((select json_agg(json_build_object(
        'id', x.id, 'kind', x.kind, 'code', x.code, 'khatmahTitle', x.khatmah_title,
        'title', x.title, 'body', x.body, 'at', x.created_at, 'read', x.read_at is not null) order by x.created_at desc)
      from (select * from private.notifications n
             where n.user_id = private.account_uid() and (p_before is null or n.created_at < p_before)
             order by n.created_at desc limit 50) x), '[]'::json));
$function$;

-- عدد غير المقروء وأحدثه (للنقطة الحمراء): يُسأل عند فتح التطبيق والرجوع إليه.
create or replace function public.inbox_unread()
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select json_build_object('count', count(*), 'latest', max(n.created_at))
    from private.notifications n where n.user_id = private.account_uid() and n.read_at is null;
$function$;

-- يعلّم إشعارًا مقروءًا، أو كل الإشعارات (p_id = null). يعيد عدد غير المقروء الباقي.
create or replace function public.inbox_read(p_id uuid default null)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null then return 0; end if;
  update private.notifications n set read_at = now()
   where n.user_id = v_uid and n.read_at is null and (p_id is null or n.id = p_id);
  return (select count(*) from private.notifications n where n.user_id = v_uid and n.read_at is null);
end;
$function$;

revoke all on function public.inbox_add from public, anon, authenticated, service_role;
revoke all on function public.inbox_share from public, anon, authenticated, service_role;
revoke all on function public.inbox_list from public, anon, authenticated, service_role;
revoke all on function public.inbox_unread from public, anon, authenticated, service_role;
revoke all on function public.inbox_read from public, anon, authenticated, service_role;
grant execute on function public.inbox_add, public.inbox_share to service_role;
grant execute on function public.inbox_list, public.inbox_unread, public.inbox_read to authenticated;
