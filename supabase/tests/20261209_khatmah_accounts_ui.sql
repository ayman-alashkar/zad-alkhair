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
  if public.account_owned_khatmahs(uo) is distinct from 1 or public.account_owned_khatmahs(ua) is distinct from 0 then raise exception 'FAIL: owned count'; end if;
  if has_function_privilege('authenticated', 'public.account_owned_khatmahs(uuid)', 'execute') then raise exception 'FAIL: owned count exposed'; end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
