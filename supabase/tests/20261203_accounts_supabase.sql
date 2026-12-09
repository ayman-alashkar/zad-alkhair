-- الحساب على Supabase Auth (٢٠٢٦١٢٠٣): الملف والسحب والدفع بالمستخدم الحالي، ومسار تيليغرام،
-- والصلاحيات. «المستخدم الحالي» هنا مطالبات رمز Supabase كما يضعها PostgREST.
do $$
declare
  u1 constant uuid := '00000000-0000-4000-8000-000000000001';
  u2 constant uuid := '00000000-0000-4000-8000-000000000002';
  r json; at1 timestamptz; nn text;
begin
  insert into auth.users (id) values (u1), (u2);

  -- غير الداخل: لا شيء
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  if public.account_me() is not null or public.account_pull() is not null then raise exception 'FAIL: anon reads an account'; end if;

  -- حساب جديد: لا ملف، والاسم مقترح من مزوّد الدخول
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u1,
    'user_metadata', json_build_object('given_name','Salem','family_name','A'),
    'app_metadata', json_build_object('providers', json_build_array('custom:zad-telegram')))::text, true);
  r := public.account_me();
  if (r->>'complete')::boolean or r->>'name' <> 'Salem A' or r->'providers'->>0 <> 'custom:zad-telegram' then raise exception 'FAIL: new account %', r; end if;

  -- الملف: الاسم وحده، دون فراغات زائدة، ولا يُقبل فارغًا ولا أطول من ٨٠ حرفًا
  if public.account_set_profile('   ') then raise exception 'FAIL: blank name accepted'; end if;
  if public.account_set_profile(repeat('ا', 81)) then raise exception 'FAIL: long name accepted'; end if;
  if not public.account_set_profile('  سالم   العلي ') then raise exception 'FAIL: profile refused'; end if;
  r := public.account_me();
  if not (r->>'complete')::boolean or r->>'name' <> 'سالم العلي' or r::jsonb ? 'phone' then raise exception 'FAIL: me %', r; end if;
  -- النسخ القديمة من التطبيق: الحقول الستة، يُحفظ منها الاسم والكنية فقط
  if not public.account_set_profile('سالم', 'الأحمد', '1990-01-01', 'm', 'SY', '+963944000111') then raise exception 'FAIL: old call refused'; end if;
  if (select name from private.profiles where user_id = u1) <> 'سالم الأحمد' then raise exception 'FAIL: old call name'; end if;
  if has_function_privilege('anon', 'public.account_set_profile(text)', 'execute') then raise exception 'FAIL: anon sets a name'; end if;

  -- الدفع والسحب والتعارض
  r := public.account_push('[{"key":"bookmarks.pages","value":{"hifz":{"v":{"page":50},"t":1}},"base":null}]');
  if not (r->>'ok')::boolean then raise exception 'FAIL: push %', r; end if;
  at1 := (r->'items'->0->>'updated_at')::timestamptz;
  r := public.account_push('[{"key":"bookmarks.pages","value":{},"base":null}]');
  if not coalesce((r->'items'->0->>'conflict')::boolean, false) then raise exception 'FAIL: conflict not reported %', r; end if;
  r := public.account_push(json_build_array(json_build_object('key','bookmarks.pages','value','{}'::json,'base',at1))::jsonb);
  if (r->'items'->0->>'conflict') is not null then raise exception 'FAIL: push on the right base %', r; end if;
  r := public.account_push('[{"key":"prefs.reader","value":{},"base":null},{"key":"device.id","value":1,"base":null}]');
  if (r->>'ok')::boolean or exists (select 1 from private.account_data where key = 'prefs.reader') then raise exception 'FAIL: half a bad push written'; end if;
  if json_array_length(public.account_pull()->'items') <> 1 then raise exception 'FAIL: pull'; end if;

  -- مستخدم آخر لا يرى شيئًا من الأول
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',u2)::text, true);
  if json_array_length(public.account_pull()->'items') <> 0 or (public.account_me()->>'complete')::boolean then raise exception 'FAIL: another user sees the account'; end if;

  -- حذف المستخدم يحذف ملفه وبياناته
  delete from auth.users where id = u1;
  if exists (select 1 from private.profiles where user_id = u1) or exists (select 1 from private.account_data where user_id = u1) then
    raise exception 'FAIL: profile or data left after the user was deleted';
  end if;

  -- دخول الختمات بتيليغرام لا يعيد رمز حساب بعد الآن
  nn := public.account_tg_start('dev-x');
  if nn is null then raise exception 'FAIL: telegram start'; end if;

  if has_function_privilege('anon', 'public.account_me()', 'execute') or has_function_privilege('anon', 'public.account_push(jsonb)', 'execute') then
    raise exception 'FAIL: anon can call account functions';
  end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
