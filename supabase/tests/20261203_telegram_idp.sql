-- مزوّد هوية تيليغرام (٢٠٢٦١٢٠٣): المفتاح الأول وحده، ونهاية الدخول مرة واحدة، والصلاحيات.
do $$
declare r json; nn text; chat constant bigint := -999000888;
begin
  r := public.idp_key_add('k1', '{"d":"secret"}', '{"kid":"k1","n":"x"}');
  if r->>'kid' <> 'k1' then raise exception 'FAIL: first key %', r; end if;
  r := public.idp_key_add('k2', '{"d":"other"}', '{"kid":"k2"}');
  if r->>'kid' <> 'k1' then raise exception 'FAIL: a second key replaced the first %', r; end if;
  if json_array_length(public.idp_keys_public()) <> 1 or public.idp_keys_public()::text like '%secret%' then
    raise exception 'FAIL: public keys %', public.idp_keys_public();
  end if;

  nn := public.account_tg_start('dev-i');
  r := public.account_tg_claim(nn, 'dev-i');
  if (r->>'pending')::boolean is not true then raise exception 'FAIL: pending %', r; end if;
  perform public.account_tg_confirm(nn, chat, 'Salem', 'A', true, 'salem_a');
  if (public.account_tg_claim(nn, 'dev-other')->>'ok')::boolean then raise exception 'FAIL: other device claimed'; end if;
  r := public.account_tg_claim(nn, 'dev-i');
  if not (r->>'ok')::boolean or (r->>'chat')::bigint <> chat or r->>'first' <> 'Salem' or r->>'username' <> 'salem_a' then raise exception 'FAIL: claim %', r; end if;
  if (public.account_tg_claim(nn, 'dev-i')->>'ok')::boolean then raise exception 'FAIL: claimed twice'; end if;

  if has_function_privilege('anon', 'public.account_tg_claim(text,text)', 'execute')
     or has_function_privilege('anon', 'public.idp_key_current()', 'execute') then
    raise exception 'FAIL: anon reaches the identity provider functions';
  end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
