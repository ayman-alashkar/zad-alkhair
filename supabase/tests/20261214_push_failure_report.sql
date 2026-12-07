-- تقرير فشل تفعيل الإشعارات: للحساب وحده، ومقيّد العدد.
do $$
declare
  u constant uuid := '00000000-0000-4000-8000-0000000000c1';
  i int;
begin
  insert into auth.users (id) values (u);
  if public.push_failure('subscribe', 'x') then raise exception 'FAIL: no session'; end if;
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u)::text, true);
  if not public.push_failure('subscribe', 'AbortError: push service error') then raise exception 'FAIL: report'; end if;
  if (select source from public.events where kind = 'push_fail' order by id desc limit 1) is distinct from 'subscribe: AbortError: push service error' then raise exception 'FAIL: stored'; end if;
  for i in 1..25 loop perform public.push_failure('s', 'e'); end loop;
  if (select count(*) from public.events where kind = 'push_fail') <> 20 then raise exception 'FAIL: limit'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
