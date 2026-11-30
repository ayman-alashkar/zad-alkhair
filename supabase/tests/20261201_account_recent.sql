-- «آخر الزيارات» مفتاح مزامنة مقبول (٢٠٢٦١٢٠١).
do $$
declare r json; tok text;
begin
  r := public.account_start_session('google', 'recent-sub', 'سالم', 'العلي', 'dev-r');
  tok := r->>'token';
  r := public.account_push(tok, '[{"key":"reading.recent","value":{"50":{"v":{"savedAt":1},"t":1}},"base":null}]');
  if not (r->>'ok')::boolean then raise exception 'FAIL: reading.recent refused %', r; end if;
  r := public.account_push(tok, '[{"key":"reading.other","value":{},"base":null}]');
  if (r->>'ok')::boolean then raise exception 'FAIL: unknown key accepted'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
