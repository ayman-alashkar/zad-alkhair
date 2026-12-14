-- الانتقال بتيليغرام يُبقي اسم العضو القديم في الختمة. كان يُعلَّم خاصًا فقط إن خالف اسم الحساب،
-- وفي لحظة الانتقال لا يكون للحساب الجديد اسم بعد، فيحلّ اسم تيليغرام محله حين يُحفظ بعد ثانية.
-- الآن يُحفظ إن لم يكن للحساب اسم أيضًا، ولا يغيّره إلا صاحبه.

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
    select m.khatmah_id, m.mid, m.name from public.members m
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
       set user_id = p_uid,
           name_custom = v_name is null or r.name is distinct from v_name
     where khatmah_id = r.khatmah_id and mid = r.mid;
    update public.khatmah
       set owner_id = p_uid
     where id = r.khatmah_id and organizer_id = r.mid and owner_id is null;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;
