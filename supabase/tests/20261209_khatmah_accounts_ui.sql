-- الختمات بالحساب، الخطوة ٦ (٢٠٢٦١٢٠٩): «ختماتي» بالمعرّف العام، وأوامر البوت تعرف صاحب الحساب
-- من هوية تيليغرام فيه، وحذف الحساب يُرفض ما دام مشرفًا.
do $$
declare
  ua constant uuid := '00000000-0000-4000-8000-0000000000e1';  -- انضم بحسابه، وله تيليغرام
  uo constant uuid := '00000000-0000-4000-8000-0000000000e2';  -- المشرف، بتيليغرام
  k uuid; r json; pid uuid;
begin
  insert into auth.users (id) values (ua), (uo);
  insert into auth.identities (user_id, provider, provider_id, identity_data) values
    (ua, 'custom:zad-telegram', '771001', '{}'), (uo, 'custom:zad-telegram', '771002', '{}');
  insert into public.khatmah (code, title, end_date, organizer_id, organizer_code, owner_id)
    values ('UI01', 'ختمة', current_date + 9, 'org', 'x', uo) returning id into k;
  insert into public.members (khatmah_id, mid, name, user_id, tg_chat_id) values
    (k, 'org', 'المشرف', uo, null), (k, 'acc', 'عضو بحساب', ua, null), (k, 'old', 'قديم', null, 771003);
  insert into public.juz (khatmah_id, number, owner_id, status) values (k, 1, 'acc', 'taken'), (k, 2, 'acc', 'taken');

  -- «ختماتي» بالمعرّف العام
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ua)::text, true);
  r := public.khatmah_mine();
  if r->0->>'publicId' is distinct from k::text then raise exception 'FAIL: publicId %', r; end if;

  -- البوت يعرف العضو بحسابه
  if (public.rest_in(771001, 'ui01')->>'rest')::int is distinct from 2 then raise exception 'FAIL: rest_in by account'; end if;
  if (public.rest_in(771003, 'UI01')->>'ok')::boolean is not true then raise exception 'FAIL: rest_in legacy'; end if;
  if (public.rest_in(999999, 'UI01')->>'ok')::boolean then raise exception 'FAIL: rest_in stranger'; end if;
  if (public.share_open(771001, 'UI01', 1)->>'ok')::boolean is not true then raise exception 'FAIL: share_open by account'; end if;
  perform public.share_draft(771001, 'خاطرة');
  r := public.share_submit(771001);
  if r->>'mode' is distinct from 'review' or (r->>'orgChat')::bigint is distinct from 771002 then raise exception 'FAIL: review goes to the organizer''s account %', r; end if;
  pid := (r->>'id')::uuid;
  if public.share_decide(pid, 771001, true)->>'why' is distinct from 'forbidden' then raise exception 'FAIL: a member approved'; end if;
  r := public.share_decide(pid, 771002, true);
  if r->>'mode' is distinct from 'publish' or json_array_length(r->'chats') is distinct from 3 or (r->>'rest')::int is distinct from 2 then
    raise exception 'FAIL: publish to every member''s chat %', r;
  end if;

  -- حذف الحساب يُرفض ما دام مشرفًا
  if public.account_owned_khatmahs(uo)::text is distinct from '["ختمة"]' or json_array_length(public.account_owned_khatmahs(ua)) is distinct from 0 then raise exception 'FAIL: owned titles'; end if;
  if has_function_privilege('authenticated', 'public.account_owned_khatmahs(uuid)', 'execute') then raise exception 'FAIL: owned count exposed'; end if;

  -- تصفّح الخاصة دون رمزها ولا أسماء أعضائها
  r := public.khatmah_peek(k::text);
  if r->>'title' is distinct from 'ختمة' or (r::jsonb) ? 'code' or json_array_length(r->'members') <> 0
     or (r->>'memberCount')::int <> 3 or (r->'juz'->0->>'ownerId') is not null or r->'juz'->0->>'status' is distinct from 'taken' then
    raise exception 'FAIL: peek %', r;
  end if;
  if public.khatmah_peek('00000000-0000-0000-0000-000000000000') is not null then raise exception 'FAIL: peek of nothing'; end if;

  -- حذف حساب المشارك: تتحرّر أجزاؤه غير المكتملة، ويبقى المكتمل باسمه
  update public.juz set status = 'done', done_at = now() where khatmah_id = k and number = 1;
  if public.account_release_parts(ua) <> 1 then raise exception 'FAIL: released parts'; end if;
  if (select owner_id from public.juz where khatmah_id = k and number = 1) is distinct from 'acc'
     or (select status from public.juz where khatmah_id = k and number = 2) <> 'free' then raise exception 'FAIL: kept the done part'; end if;
  update public.juz set status = 'taken', done_at = null, owner_id = 'acc' where khatmah_id = k and number in (1, 2);

  -- الانتقال بلا خطوات: جهاز مسجّل على عضوية مربوطة بتيليغرام
  update public.members set device = 'dev-old', devices = array['dev-old', 'dev-2'] where khatmah_id = k and mid = 'old';
  update public.members set devices = array['dev-shared'] where khatmah_id = k and mid in ('old', 'acc');
  update public.members set tg_chat_id = 771001 where khatmah_id = k and mid = 'acc';
  r := public.legacy_account_claim('dev-old');
  if (r->>'chat')::bigint is distinct from 771003 then raise exception 'FAIL: legacy claim %', r; end if;
  if public.legacy_account_claim('dev-shared')->>'why' is distinct from 'shared' then raise exception 'FAIL: a shared phone is not guessed'; end if;
  if public.legacy_account_claim('nobody')->>'why' is distinct from 'none' then raise exception 'FAIL: unknown device'; end if;
  perform public.legacy_account_claim('dev-old'); perform public.legacy_account_claim('dev-old'); perform public.legacy_account_claim('dev-old'); perform public.legacy_account_claim('dev-old');
  if public.legacy_account_claim('dev-old')->>'why' is distinct from 'busy' then raise exception 'FAIL: rate limit'; end if;

  -- رابط الدخول في رسالة البوت، ولمن انضم بحسابه أيضًا
  update public.members set tg_chat_id = null where khatmah_id = k and mid = 'acc';
  declare t text;
  begin
    t := public.issue_login_link(771001);
    if t is null then raise exception 'FAIL: link for an account member'; end if;
    if public.login_link_chat(t) is distinct from 771001 then raise exception 'FAIL: link chat'; end if;
    if public.login_link_chat('0' || substr(t, 2)) is not null and substr(t, 1, 1) <> '0' then raise exception 'FAIL: wrong token'; end if;
    if public.issue_login_link(888888) is not null then raise exception 'FAIL: link for a stranger'; end if;
  end;
  if has_function_privilege('anon', 'public.legacy_account_claim(text)', 'execute') or has_function_privilege('authenticated', 'public.login_link_chat(text)', 'execute') then
    raise exception 'FAIL: server-only functions exposed';
  end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
