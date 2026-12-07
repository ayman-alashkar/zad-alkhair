-- الحساب المحذوف: account_me وaccount_pull يقولان {gone:true} لجلسة بقيت على جهاز آخر.
do $$
declare
  u constant uuid := '00000000-0000-4000-8000-0000000000d1';
  gone constant uuid := '00000000-0000-4000-8000-0000000000d2';
begin
  insert into auth.users (id) values (u);
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u)::text, true);
  if (public.account_me()->>'gone') is not null or (public.account_pull()->>'gone') is not null then raise exception 'FAIL: a live account is not gone'; end if;
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',gone)::text, true);
  if (public.account_me()->>'gone') is distinct from 'true' then raise exception 'FAIL: account_me gone'; end if;
  if (public.account_pull()->>'gone') is distinct from 'true' then raise exception 'FAIL: account_pull gone'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
