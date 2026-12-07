-- الختمات بالحساب، الخطوة ٥ (٢٠٢٦١٢٠٨): دوال الختمة بالحساب.
-- لكل صلاحية اختبار: الزائر يشاهد فقط، والعضو لنفسه فقط، والمشرف لختمته فقط.
do $$
declare
  uo constant uuid := '00000000-0000-4000-8000-0000000000d1';  -- المشرف (تيليغرام)
  ua constant uuid := '00000000-0000-4000-8000-0000000000d2';  -- عضو (إشعارات التطبيق)
  ub constant uuid := '00000000-0000-4000-8000-0000000000d3';  -- عضو آخر (تيليغرام)
  un constant uuid := '00000000-0000-4000-8000-0000000000d4';  -- حساب بلا قناة
  uf constant uuid := '00000000-0000-4000-8000-0000000000d5';  -- حساب بلا ملف شخصي
  r json; v json; kc text; kc2 text; k uuid; ma text; mb text; mo text; mg text; i int;
begin
  insert into auth.users (id) values (uo), (ua), (ub), (un), (uf);
  insert into auth.identities (user_id, provider, provider_id, identity_data) values
    (uo, 'custom:zad-telegram', '661001', '{}'), (ub, 'custom:zad-telegram', '661003', '{}'), (uf, 'custom:zad-telegram', '661005', '{}');
  insert into private.profiles (user_id, first_name, family_name, birth_date, gender, nationality, phone) values
    (uo, 'أيمن', 'أ', '1990-01-01', 'm', 'SY', '+963944000401'),
    (ua, 'هالة', 'ب', '1990-01-01', 'f', 'SY', '+963944000402'),
    (ub, 'سامر', 'ج', '1990-01-01', 'm', 'SY', '+963944000403'),
    (un, 'نور', 'د', '1990-01-01', 'f', 'SY', '+963944000404');
  insert into private.push_subscriptions (user_id, endpoint, p256dh, auth) values (ua, 'https://push.example/a', 'k', 'a');

  -- الزائر: لا ينشئ ولا ينضم، ويشاهد
  perform set_config('request.jwt.claims', '', true);
  if public.khatmah_create('ختمة', '', current_date + 30, 20, 0, 'private')->>'error' is distinct from 'not_signed_in' then raise exception 'FAIL: visitor created'; end if;

  -- الشروط قبل الإنشاء: الملف ثم القناة
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uf)::text, true);
  if public.khatmah_create('ختمة', '', current_date + 30, 20, 0, 'private')->>'error' is distinct from 'no_profile' then raise exception 'FAIL: no profile'; end if;
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',un)::text, true);
  if public.khatmah_create('ختمة', '', current_date + 30, 20, 0, 'private')->>'error' is distinct from 'no_channel' then raise exception 'FAIL: no channel'; end if;

  -- الإنشاء
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uo)::text, true);
  if public.khatmah_create('', '', current_date + 30, 20, 0, 'private')->>'error' is distinct from 'invalid' then raise exception 'FAIL: empty title'; end if;
  if public.khatmah_create('ختمة', '', current_date - 1, 20, 0, 'private')->>'error' is distinct from 'invalid' then raise exception 'FAIL: past end'; end if;
  if public.khatmah_create('ختمة', '', current_date + 30, 24, 0, 'private')->>'error' is distinct from 'invalid' then raise exception 'FAIL: bad hour'; end if;
  r := public.khatmah_create('ختمة رمضان', 'على نية الوالدين', current_date + 30, 20, 30, 'public');
  if not (r->>'ok')::boolean or length(r->>'code') is distinct from 4 then raise exception 'FAIL: create %', r; end if;
  kc := r->>'code';
  select id into k from public.khatmah where public.khatmah.code = kc;
  if (select owner_id from public.khatmah where id = k) is distinct from uo then raise exception 'FAIL: owner'; end if;
  if (select count(*) from public.juz where khatmah_id = k) is distinct from 30 then raise exception 'FAIL: 30 parts'; end if;
  select mid into mo from public.members where khatmah_id = k and user_id = uo;
  if mo is null or mo not like '~%' or (select name from public.members where khatmah_id = k and mid = mo) is distinct from 'أيمن أ' then
    raise exception 'FAIL: organizer membership';
  end if;
  if (select organizer_id from public.khatmah where id = k) is distinct from mo then raise exception 'FAIL: organizer id'; end if;
  -- الختمة الجديدة لا تفتحها الدوال القديمة برمز
  if public._organizer_device_ok(k, 'anything', 'dev') then raise exception 'FAIL: sealed organizer code opened'; end if;

  -- المشاهدة: الزائر يرى بلا «me»، والمشرف يرى نفسه مشرفًا
  perform set_config('request.jwt.claims', '', true);
  v := public.khatmah_view(lower(kc));
  if v->>'title' is distinct from 'ختمة رمضان' or v->'me' is not null and v->>'me' is not null or json_array_length(v->'members') is distinct from 1 or json_array_length(v->'juz') is distinct from 30 then
    raise exception 'FAIL: visitor view %', v;
  end if;
  if v->'members'->0->>'quiet' is not null then raise exception 'FAIL: visitor sees channel state'; end if;
  if public.khatmah_view('ZZZZ') is not null then raise exception 'FAIL: view of a missing khatmah'; end if;
  if public.khatmah_join(kc)->>'error' is distinct from 'not_signed_in' then raise exception 'FAIL: visitor joined'; end if;

  -- الانضمام
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',un)::text, true);
  if public.khatmah_join(kc)->>'error' is distinct from 'no_channel' then raise exception 'FAIL: join without channel'; end if;
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ua)::text, true);
  r := public.khatmah_join(kc);
  if not (r->>'joined')::boolean then raise exception 'FAIL: join %', r; end if;
  ma := r->>'id';
  if (public.khatmah_join(kc)->>'joined')::boolean then raise exception 'FAIL: joined twice'; end if;
  if (select count(*) from public.members where khatmah_id = k and user_id = ua) is distinct from 1 then raise exception 'FAIL: duplicate membership'; end if;
  v := public.khatmah_view(kc);
  if v->'me'->>'id' is distinct from ma or (v->'me'->>'organizer')::boolean then raise exception 'FAIL: member view %', v->'me'; end if;
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ub)::text, true);
  mb := public.khatmah_join(kc)->>'id';

  -- أفعال الجزء: العضو لنفسه فقط
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ua)::text, true);
  if not (public.khatmah_take(kc, 1)->>'ok')::boolean then raise exception 'FAIL: take'; end if;
  if public.khatmah_take(kc, 1)->>'error' is distinct from 'taken' then raise exception 'FAIL: take twice'; end if;
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ub)::text, true);
  if public.khatmah_take(kc, 1)->>'error' is distinct from 'taken' then raise exception 'FAIL: took a taken part'; end if;
  if public.khatmah_release(kc, 1)->>'error' is distinct from 'not_allowed' then raise exception 'FAIL: released another''s part'; end if;
  if public.khatmah_done(kc, 1, true)->>'error' is distinct from 'not_allowed' then raise exception 'FAIL: marked another''s part'; end if;
  perform public.khatmah_take(kc, 2);
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ua)::text, true);
  r := public.khatmah_done(kc, 1, true);
  if r->>'ownerId' is distinct from ma or (select status from public.juz where khatmah_id = k and number = 1) is distinct from 'done' then raise exception 'FAIL: done %', r; end if;
  if not exists (select 1 from public.reading_history where khatmah_id = k and member_id = ma and juz_number = 1) then raise exception 'FAIL: history'; end if;
  if (public.khatmah_history(kc)->>'readCount')::int is distinct from 1 then raise exception 'FAIL: my history'; end if;
  perform public.khatmah_done(kc, 1, false);
  if (select status from public.juz where khatmah_id = k and number = 1) is distinct from 'taken' or exists (select 1 from public.reading_history where khatmah_id = k and member_id = ma) then
    raise exception 'FAIL: undo done';
  end if;
  if public.khatmah_release(kc, 2)->>'error' is distinct from 'not_allowed' then raise exception 'FAIL: member released another''s part'; end if;

  -- «ختماتي»
  r := public.khatmah_mine();
  if json_array_length(r) is distinct from 1 or r->0->>'code' is distinct from kc or (r->0->>'organizer')::boolean or (r->0->'mine')::text is distinct from '[1]' then raise exception 'FAIL: mine %', r; end if;

  -- التذكير: وقت خاص، ثم لا تذكير
  if not (public.khatmah_my_reminder(kc, true, 6, 15)->>'ok')::boolean then raise exception 'FAIL: my reminder'; end if;
  if (select reminder_hour || ':' || reminder_minute from public.members where khatmah_id = k and mid = ma) is distinct from '6:15' then raise exception 'FAIL: reminder saved'; end if;
  if public.khatmah_my_reminder(kc, true, 6, null)->>'error' is distinct from 'invalid' then raise exception 'FAIL: half a time'; end if;
  perform public.khatmah_my_reminder(kc, false, null, null);
  if not (select exempt from public.members where khatmah_id = k and mid = ma) then raise exception 'FAIL: no reminder'; end if;
  perform public.khatmah_my_reminder(kc, true, null, null);
  if (select exempt or reminder_hour is not null from public.members where khatmah_id = k and mid = ma) then raise exception 'FAIL: back to default'; end if;

  -- الاسم داخل الختمة: يبقى إن تغيّر اسم الحساب، والفارغ يعيده
  if public.khatmah_rename(kc, ma, '  أم أحمد ')->>'name' is distinct from 'أم أحمد' then raise exception 'FAIL: rename self'; end if;
  update private.profiles set first_name = 'هلا' where user_id = ua;
  if (select name from public.members where khatmah_id = k and mid = ma) is distinct from 'أم أحمد' then raise exception 'FAIL: custom name kept'; end if;
  if (public.khatmah_view(kc)->'me'->>'nameCustom')::boolean is not true then raise exception 'FAIL: nameCustom'; end if;
  if public.khatmah_rename(kc, ma, '')->>'name' is distinct from 'هلا ب' then raise exception 'FAIL: reset name'; end if;
  update private.profiles set first_name = 'هالة' where user_id = ua;
  if (select name from public.members where khatmah_id = k and mid = ma) is distinct from 'هالة ب' then raise exception 'FAIL: follows account again'; end if;
  if public.khatmah_rename(kc, mb, 'غيره')->>'error' is distinct from 'not_allowed' then raise exception 'FAIL: renamed another member'; end if;

  -- أفعال المشرف ممنوعة على العضو
  if public.khatmah_add_name(kc, 'اسم')->>'error' is distinct from 'not_owner' then raise exception 'FAIL: member added a name'; end if;
  if public.khatmah_settings(kc, 'x', '', current_date + 5, 1, 0, 'private')->>'error' is distinct from 'not_owner' then raise exception 'FAIL: member settings'; end if;
  if public.khatmah_assign(kc, 3, ma)->>'error' is distinct from 'not_owner' then raise exception 'FAIL: member assigned'; end if;
  if public.khatmah_remove(kc, mb)->>'error' is distinct from 'not_owner' then raise exception 'FAIL: member removed'; end if;
  if public.khatmah_transfer(kc, ma)->>'error' is distinct from 'not_owner' then raise exception 'FAIL: member transferred'; end if;
  if public.khatmah_merge(kc, mb, ma)->>'error' is distinct from 'not_owner' then raise exception 'FAIL: member merged'; end if;

  -- المشرف: الأسماء التي يديرها، والإسناد، والتعليم نيابة، والدمج
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uo)::text, true);
  if public.khatmah_add_name(kc, '  ')->>'error' is distinct from 'invalid' then raise exception 'FAIL: empty managed name'; end if;
  mg := public.khatmah_add_name(kc, 'أبو طارق')->>'id';
  if public.khatmah_rename(kc, mg, 'أبو طارق الحلبي')->>'name' is distinct from 'أبو طارق الحلبي' then raise exception 'FAIL: rename managed'; end if;
  if public.khatmah_rename(kc, ma, 'غيره')->>'error' is distinct from 'not_allowed' then raise exception 'FAIL: organizer renamed an account member'; end if;
  if not (public.khatmah_assign(kc, 3, mg)->>'ok')::boolean then raise exception 'FAIL: assign'; end if;
  if not (public.khatmah_done(kc, 3, true)->>'ok')::boolean then raise exception 'FAIL: organizer marks for a managed name'; end if;
  if public.khatmah_assign(kc, 3, ma)->>'error' is distinct from 'done' then raise exception 'FAIL: reassign a done part'; end if;
  if not (public.khatmah_release(kc, 2)->>'ok')::boolean then raise exception 'FAIL: organizer releases'; end if;
  v := public.khatmah_view(kc);
  if (select count(*) from json_array_elements(v->'members') e where e->>'kind' = 'managed') is distinct from 1 then raise exception 'FAIL: managed kind'; end if;
  if (select (e->>'quiet')::boolean from json_array_elements(v->'members') e where e->>'id' = mg) is not true
     or (select (e->>'quiet')::boolean from json_array_elements(v->'members') e where e->>'id' = ma) is not false then
    raise exception 'FAIL: quiet flags %', v->'members';
  end if;
  if public.khatmah_merge(kc, ma, mg)->>'error' is distinct from 'not_allowed' then raise exception 'FAIL: merged an account member away'; end if;
  r := public.khatmah_merge(kc, mg, ma);
  if (r->>'moved')::int is distinct from 1 or (select owner_id from public.juz where khatmah_id = k and number = 3) is distinct from ma
     or exists (select 1 from public.members where khatmah_id = k and mid = mg)
     or not exists (select 1 from public.reading_history where khatmah_id = k and member_id = ma and juz_number = 3) then
    raise exception 'FAIL: merge %', r;
  end if;
  if not (public.khatmah_settings(kc, 'ختمة شوال', null, current_date + 40, 6, 0, 'private')->>'ok')::boolean then raise exception 'FAIL: settings'; end if;
  if (select title || '/' || access_type from public.khatmah where id = k) is distinct from 'ختمة شوال/private' then
    raise exception 'FAIL: settings saved %', (select title || '/' || access_type from public.khatmah where id = k);
  end if;
  if public.khatmah_leave(kc)->>'error' is distinct from 'owner_stays' then raise exception 'FAIL: owner left'; end if;
  if public.khatmah_remove(kc, mo)->>'error' is distinct from 'owner_stays' then raise exception 'FAIL: owner removed self'; end if;

  -- لا يدير ختمة غيره
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ub)::text, true);
  kc2 := public.khatmah_create('ختمة سامر', '', current_date + 10, 21, 0, 'private')->>'code';
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uo)::text, true);
  if public.khatmah_add_name(kc2, 'اسم')->>'error' is distinct from 'not_owner' then raise exception 'FAIL: managed another''s khatmah'; end if;
  if public.khatmah_take(kc2, 1)->>'error' is distinct from 'not_member' then raise exception 'FAIL: non-member took a part'; end if;
  if public.khatmah_new_round(uo, kc2, current_date + 9, 'r1')->>'error' is distinct from 'not_owner' then raise exception 'FAIL: new round on another''s khatmah'; end if;
  if public.khatmah_end(uo, kc2)->>'error' is distinct from 'not_owner' then raise exception 'FAIL: ended another''s khatmah'; end if;

  -- المغادرة ثم العودة بالسجل نفسه
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',ua)::text, true);
  r := public.khatmah_leave(kc);
  if (r->>'freed')::int is distinct from 1 or (r->>'kept')::int is distinct from 1 then raise exception 'FAIL: leave %', r; end if;
  if public.khatmah_take(kc, 4)->>'error' is distinct from 'not_member' then raise exception 'FAIL: left member took a part'; end if;
  if json_array_length(public.khatmah_mine()) is distinct from 0 then raise exception 'FAIL: mine after leaving'; end if;
  r := public.khatmah_join(kc);
  if r->>'id' is distinct from ma or not (r->>'joined')::boolean then raise exception 'FAIL: rejoin %', r; end if;

  -- الجهاز القديم لا يأخذ عضوية لها حساب بالاسم
  r := public.sign_in(kc, ma, 'منتحل', 'evil-device');
  if not coalesce((r->>'taken')::boolean, false) or (select device from public.members where khatmah_id = k and mid = ma) is not null then
    raise exception 'FAIL: legacy sign_in took an account membership %', r;
  end if;

  -- رسالة المشرف ودورة جديدة وإنهاء: للخادم وحده، وللمالك وحده
  r := public.khatmah_message_targets(uo, kc);
  if json_array_length(r->'chats') is distinct from 3 then raise exception 'FAIL: message targets %', r; end if;
  if public.khatmah_message_targets(ua, kc)->>'error' is distinct from 'not_owner' then raise exception 'FAIL: member messaged'; end if;
  r := public.khatmah_message_targets(uo, kc, ma);
  if json_array_length(r->'chats') is distinct from 1 or r->'chats'->0->>'channel' is distinct from 'push' then raise exception 'FAIL: one target %', r; end if;
  r := public.khatmah_new_round(uo, kc, current_date + 30, 'req-1');
  if (r->>'roundNo')::int is distinct from 2 or json_array_length(r->'chats') is distinct from 3 then raise exception 'FAIL: new round %', r; end if;
  if (select count(*) from public.juz where khatmah_id = k and status = 'free') is distinct from 30 then raise exception 'FAIL: parts freed'; end if;
  if (public.khatmah_new_round(uo, kc, current_date + 30, 'req-1')->>'retry')::boolean is not true or (select round_no from public.khatmah where id = k) is distinct from 2 then raise exception 'FAIL: repeated request'; end if;

  -- نقل الإشراف إلى عضو له حساب فقط
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uo)::text, true);
  mg := public.khatmah_add_name(kc, 'أم مجد')->>'id';
  if public.khatmah_transfer(kc, mg)->>'error' is distinct from 'not_allowed' then raise exception 'FAIL: transferred to a managed name'; end if;
  if not (public.khatmah_transfer(kc, mb)->>'ok')::boolean then raise exception 'FAIL: transfer'; end if;
  if (select owner_id::text || organizer_id from public.khatmah where id = k) is distinct from ub::text || mb then raise exception 'FAIL: transfer saved'; end if;
  if public.khatmah_add_name(kc, 'اسم')->>'error' is distinct from 'not_owner' then raise exception 'FAIL: old owner still manages'; end if;
  if not (public.khatmah_leave(kc)->>'ok')::boolean then raise exception 'FAIL: former owner leaves'; end if;

  -- الإنهاء يعيد طرق الأعضاء ويحذف الختمة
  r := public.khatmah_end(ub, kc);
  if r->>'title' is distinct from 'ختمة شوال' or json_array_length(r->'chats') is distinct from 2 or exists (select 1 from public.khatmah where id = k) then
    raise exception 'FAIL: end %', r;
  end if;

  -- الحدود: خمس ختمات في اليوم (الأولى نُقلت إلى غيره)
  perform set_config('request.jwt.claims', json_build_object('role','authenticated','sub',uo)::text, true);
  for i in 1..5 loop perform public.khatmah_create('ختمة ' || i, '', current_date + 10, 20, 0, 'private'); end loop;
  if public.khatmah_create('السادسة', '', current_date + 10, 20, 0, 'private')->>'error' is distinct from 'limit_day' then raise exception 'FAIL: daily limit'; end if;
  update public.khatmah set created_at = now() - interval '2 days' where owner_id = uo;
  for i in 1..15 loop
    insert into public.khatmah (code, title, end_date, organizer_id, organizer_code, owner_id, created_at)
      values ('L' || lpad(i::text, 3, '0'), 'ق', current_date + 9, 'x' || i, 'x', uo, now() - interval '3 days') returning id into k;
    insert into public.juz (khatmah_id, number) values (k, 1);
  end loop;
  if public.khatmah_create('الحادية والعشرون', '', current_date + 10, 20, 0, 'private')->>'error' is distinct from 'limit_active' then raise exception 'FAIL: active limit'; end if;

  -- الصلاحيات: دوال الخادم ليست للمتصفح
  if has_function_privilege('authenticated', 'public.khatmah_end(uuid, text)', 'execute')
     or has_function_privilege('anon', 'public.khatmah_new_round(uuid, text, date, text)', 'execute')
     or has_function_privilege('authenticated', 'public.khatmah_message_targets(uuid, text, text)', 'execute') then
    raise exception 'FAIL: server functions exposed';
  end if;
  if has_function_privilege('anon', 'public.khatmah_join(text)', 'execute') or not has_function_privilege('anon', 'public.khatmah_view(text)', 'execute') then
    raise exception 'FAIL: browser grants';
  end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
