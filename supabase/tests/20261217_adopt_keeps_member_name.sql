-- الانتقال بتيليغرام قبل أن يكون للحساب اسم (٢٠٢٦١٢١٧): يبقى اسم العضو القديم في الختمة، ولا يحلّ
-- محله اسم تيليغرام حين يُحفظ اسم الحساب بعد ذلك.
do $$
declare
  u constant uuid := '00000000-0000-4000-8000-000000001217';
  k uuid;
begin
  insert into auth.users (id) values (u);
  insert into auth.identities (user_id, provider, provider_id, identity_data)
    values (u, 'custom:zad-telegram', '777901', '{"sub":"777901"}');
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code)
    values ('TK01', 'ختمة', current_date + 30, 'org', 'x') returning id into k;
  insert into public.members (khatmah_id, mid, name, tg_chat_id) values
    (k, 'org', 'المنظم', null), (k, 'r', 'رضوان', 777901);

  if private.adopt_telegram(u) <> 1 then raise exception 'FAIL: not adopted'; end if;
  insert into private.profiles (user_id, name) values (u, 'Radwan K');
  if (select name || ':' || name_custom from public.members where khatmah_id = k and mid = 'r') <> 'رضوان:true' then
    raise exception 'FAIL: old name replaced: %', (select name from public.members where khatmah_id = k and mid = 'r');
  end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
