-- «الإشعارات» (٢٠٢٦١٢١١): شكر إتمام الجزء يُحفظ، والأنواع الأخرى ما زالت تُرفض.
do $$
declare
  u constant uuid := '00000000-0000-4000-8000-0000000000f9';
  k uuid;
begin
  insert into auth.users (id) values (u);
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code) values ('DP01', 'ختمة الشكر', current_date + 9, 'a', 'x') returning id into k;
  if public.inbox_add(u, 'done_part', 'DP01', 'تقبّل الله منك', 'أتممت الجزء ٣.', 'delivery:1') is null then raise exception 'FAIL: done_part kept'; end if;
  begin
    perform public.inbox_add(u, 'other', 'DP01', 't', 'b', null);
    raise exception 'FAIL: unknown kind';
  exception when check_violation then null;
  end;
  raise exception 'ALL_TESTS_PASSED';
end $$;
