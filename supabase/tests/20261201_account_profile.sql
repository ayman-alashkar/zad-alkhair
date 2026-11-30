-- اختبارات بيانات الحساب الإلزامية (٢٠٢٦١٢٠١): الميلاد والجنس والجنسية والهاتف.
do $$
declare
  r json; nn text; tok text; old_tok text;
  chat constant bigint := -999000777;
begin
  -- حساب جديد دون البيانات أو ببيانات خاطئة: تُطلب، ولا يُنشأ شيء
  nn := public.account_tg_start('dev-p');
  perform public.account_tg_confirm(nn, chat, 'Omar', 'K', true);
  r := public.account_tg_finish(nn, 'dev-p', 'عمر', 'الخطيب');
  if not coalesce((r->>'need_profile')::boolean, false) then raise exception 'FAIL: created without profile %', r; end if;
  r := public.account_tg_finish(nn, 'dev-p', 'عمر', 'الخطيب', current_date + 1, 'm', 'SY', '+963944000111');
  if not coalesce((r->>'need_profile')::boolean, false) then raise exception 'FAIL: future birth date accepted %', r; end if;
  r := public.account_tg_finish(nn, 'dev-p', 'عمر', 'الخطيب', '1990-01-01', 'x', 'SY', '+963944000111');
  if not coalesce((r->>'need_profile')::boolean, false) then raise exception 'FAIL: bad gender accepted %', r; end if;
  r := public.account_tg_finish(nn, 'dev-p', 'عمر', 'الخطيب', '1990-01-01', 'm', 'SY', '0944000111');
  if not coalesce((r->>'need_profile')::boolean, false) then raise exception 'FAIL: local phone accepted %', r; end if;
  r := public.account_tg_finish(nn, 'dev-p', 'عمر', 'الخطيب', '1990-01-01', 'm', 'Syria', '+963944000111');
  if not coalesce((r->>'need_profile')::boolean, false) then raise exception 'FAIL: local phone accepted %', r; end if;
  if exists (select 1 from private.account_identities where subject = chat::text) then raise exception 'FAIL: account created early'; end if;

  -- كاملة: يُنشأ الحساب ببياناته
  r := public.account_tg_finish(nn, 'dev-p', 'عمر', 'الخطيب', '1990-01-01', 'm', 'SY', '+963944000111');
  if not (r->>'ok')::boolean then raise exception 'FAIL: create %', r; end if;
  tok := r->>'token';
  r := public.account_me(tok);
  if r->>'birth_date' <> '1990-01-01' or r->>'gender' <> 'm' or r->>'phone' <> '+963944000111' or r->>'nationality' <> 'SY' or not (r->>'complete')::boolean then
    raise exception 'FAIL: me %', r;
  end if;

  -- التعديل: كل البيانات معًا، والناقص يُرفض
  if not public.account_set_profile(tok, 'عمر', 'الخطيب', '1991-02-03', 'm', 'SY', '+819012345678') then raise exception 'FAIL: set profile'; end if;
  if public.account_me(tok)->>'phone' <> '+819012345678' then raise exception 'FAIL: phone not saved'; end if;
  if public.account_set_profile(tok, 'عمر', 'الخطيب', null, 'm', 'SY', '+819012345678') then raise exception 'FAIL: missing birth accepted'; end if;
  if public.account_set_profile(repeat('0', 64), 'عمر', 'الخطيب', '1991-02-03', 'm', 'SY', '+819012345678') then raise exception 'FAIL: unknown token'; end if;

  -- حساب قديم دون بيانات: يدخل كما هو، وaccount_me يقول إنها ناقصة
  r := public.account_start_session('google', 'old-sub', 'قديم', 'حساب', 'dev-o');
  old_tok := r->>'token';
  if (public.account_me(old_tok)->>'complete')::boolean then raise exception 'FAIL: old account marked complete'; end if;
  if not has_function_privilege('anon', 'public.account_set_profile(text,text,text,date,text,text,text)', 'execute') then raise exception 'FAIL: anon cannot set profile'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
