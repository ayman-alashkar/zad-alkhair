-- اختبارات الدخول إلى الحساب بتيليغرام (٢٠٢٦١٢٠١)، بعد إضافة البيانات الإلزامية (account_profile). تُشغَّل داخل معاملة تُلغى في آخرها.
do $$
declare
  r json; c1 text; k1 uuid; nn text; n2 text; tok text;
  chat constant bigint := -999000555;
  stranger constant bigint := -999000666;
begin
  r := public.create_khatmah('اختبار الحساب', '', current_date + 7, 20, 0, 'منظم', 'منظم', '123456', 'dev-org', 'private');
  c1 := r->>'code'; select id into k1 from public.khatmah where code = c1;
  perform public.sign_in(c1, 'سالم', 'سالم', 'dev-a', null);
  update public.members set tg_chat_id = chat where mid = 'سالم' and khatmah_id = k1;

  -- البدء: رمز ٣٢ محرفًا، و/start acct_<رمز> ضمن حد تيليغرام (٦٤)
  nn := public.account_tg_start('dev-new');
  if nn is null or nn !~ '^[0-9a-f]{32}$' or length('acct_' || nn) > 64 then raise exception 'FAIL: nonce %', nn; end if;
  if public.account_tg_start('') is not null then raise exception 'FAIL: empty device'; end if;

  -- قبل التأكيد: انتظار. والمعاينة في البوت لا تؤكّد
  r := public.account_tg_finish(nn, 'dev-new');
  if (r->>'pending')::boolean is not true then raise exception 'FAIL: expected pending %', r; end if;
  r := public.account_tg_confirm(nn, chat, 'Salem', 'A', false);
  if not (r->>'ok')::boolean or r->>'name' is not null then raise exception 'FAIL: preview %', r; end if;
  r := public.account_tg_finish(nn, 'dev-new');
  if (r->>'pending')::boolean is not true then raise exception 'FAIL: preview confirmed %', r; end if;

  -- جهاز آخر لا يكمل طلب غيره
  r := public.account_tg_confirm(nn, chat, ' سالم ', 'العلي', true);
  if not (r->>'ok')::boolean then raise exception 'FAIL: confirm %', r; end if;
  r := public.account_tg_finish(nn, 'dev-thief');
  if (r->>'ok')::boolean or (r->>'pending')::boolean then raise exception 'FAIL: other device finished %', r; end if;
  -- حساب تيليغرام آخر لا يؤكد الطلب نفسه بعد تأكيده
  r := public.account_tg_confirm(nn, stranger, 'x', 'y', true);
  if (r->>'ok')::boolean then raise exception 'FAIL: second chat confirmed %', r; end if;

  -- حساب جديد: يُطلب الاسم والكنية مقترحين من تيليغرام، والطلب يبقى صالحًا
  r := public.account_tg_finish(nn, 'dev-new');
  if not coalesce((r->>'need_profile')::boolean, false) or r->>'first' <> 'سالم' or r->>'family' <> 'العلي' then
    raise exception 'FAIL: need_profile %', r;
  end if;
  r := public.account_tg_finish(nn, 'dev-new', 'سالم', '');
  if not coalesce((r->>'need_profile')::boolean, false) then raise exception 'FAIL: blank family accepted %', r; end if;
  r := public.account_tg_finish(nn, 'dev-new', 'سالم', 'العلي', '1990-05-01', 'm', 'SY', '+963944000111');
  if not (r->>'ok')::boolean or not (r->>'new')::boolean or length(r->>'token') <> 64 then raise exception 'FAIL: create %', r; end if;
  tok := r->>'token';
  if json_array_length(r->'memberships') <> 1 then raise exception 'FAIL: memberships %', r; end if;
  if not exists (select 1 from public.members where khatmah_id = k1 and mid = 'سالم' and 'dev-new' = any(devices)) then
    raise exception 'FAIL: device not attached to the khatmah';
  end if;
  if public.account_me(tok)->>'family_name' <> 'العلي' then raise exception 'FAIL: me'; end if;
  -- الطلب يُستهلك
  r := public.account_tg_finish(nn, 'dev-new', 'سالم', 'العلي', '1990-05-01', 'm', 'SY', '+963944000111');
  if (r->>'ok')::boolean then raise exception 'FAIL: nonce reused %', r; end if;

  -- مرة ثانية من جهاز آخر: الحساب نفسه دون سؤال الاسم، والبوت يعرف الاسم
  n2 := public.account_tg_start('dev-two');
  r := public.account_tg_confirm(n2, chat, 'Other', 'Name', false);
  if r->>'name' <> 'سالم العلي' then raise exception 'FAIL: bot name %', r; end if;
  perform public.account_tg_confirm(n2, chat, 'Other', 'Name', true);
  r := public.account_tg_finish(n2, 'dev-two');
  if not (r->>'ok')::boolean or (r->>'new')::boolean then raise exception 'FAIL: second login %', r; end if;
  if (select count(*) from private.account_identities where provider = 'telegram' and subject = chat::text) <> 1 then
    raise exception 'FAIL: duplicate identity';
  end if;

  -- من ليس في أي ختمة يدخل أيضًا
  n2 := public.account_tg_start('dev-s');
  perform public.account_tg_confirm(n2, stranger, 'Huda', '', true);
  r := public.account_tg_finish(n2, 'dev-s', 'هدى', 'الحسن', '1995-01-02', 'f', 'SY', '+819012345678');
  if not (r->>'ok')::boolean or json_array_length(r->'memberships') <> 0 then raise exception 'FAIL: stranger %', r; end if;

  -- دخول الختمات بتيليغرام يعطي جلسة حساب لمن له حساب، ولا يعطيها لغيره
  n2 := public.start_tg_login('dev-k', c1);
  perform public.confirm_tg_login(n2, chat, true);
  r := public.finish_tg_login(n2, 'dev-k');
  if not (r->>'ok')::boolean or public.account_me(r->>'account') is null then raise exception 'FAIL: khatmah login gave no account %', r; end if;
  delete from private.accounts where id = (select account_id from private.account_identities where subject = chat::text);
  n2 := public.start_tg_login('dev-k2', c1);
  perform public.confirm_tg_login(n2, chat, true);
  r := public.finish_tg_login(n2, 'dev-k2');
  if not (r->>'ok')::boolean or r->>'account' is not null then raise exception 'FAIL: account token without an account %', r; end if;

  -- الصلاحيات: المتصفح لا يؤكد
  if has_function_privilege('anon', 'public.account_tg_confirm(text,bigint,text,text,boolean)', 'execute') then raise exception 'FAIL: anon can confirm'; end if;
  if not has_function_privilege('anon', 'public.account_tg_finish(text,text,text,text,date,text,text,text)', 'execute') then raise exception 'FAIL: anon cannot finish'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
