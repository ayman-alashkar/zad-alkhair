-- إحصاءات ميزات الحافظ: الجمع، والقص، ورفض المفاتيح الغريبة، والأجهزة القديمة بلا features، واللوحتان.
do $$
declare
  d uuid := '0b8f2c1e-1111-4222-8333-444455556666';
  d2 uuid := '0b8f2c1e-2222-4222-8333-444455556666';
  today date := (now() at time zone 'Asia/Riyadh')::date;
  f jsonb;
  r record;
begin
  -- جهاز قديم: لا يرسل features، ويعمل كما كان.
  perform public.record_usage(d, today, 'android', false, '{"reader": 1}'::jsonb, 'Asia/Damascus', null, true);
  if (select features from public.usage_daily where device_id = d and day = today) <> '{}'::jsonb then
    raise exception 'old client got features';
  end if;

  perform public.record_usage(d, today, 'android', false, '{"reader": 1}'::jsonb, 'Asia/Damascus', null, true,
    '{"riwaya.warsh": 2, "card.qiraat": 3, "tafsir.al-qurtubi": 1, "riwaya_listen.warsh": 90,
      "tajweed": 1, "hafiz.note": 1, "bogus": 5, "card.QIRAAT": 1, "riwaya.warsh.x": 1,
      "card.meaning": -4, "hafiz.highlight": "7", "tafsir.al-baghawi": 0}'::jsonb);
  perform public.record_usage(d, today, 'android', false, '{}'::jsonb, 'Asia/Damascus', null, true,
    '{"riwaya.warsh": 1, "card.qiraat": 600, "riwaya_listen.warsh": 90000}'::jsonb);

  select features into f from public.usage_daily where device_id = d and day = today;
  if f <> '{"riwaya.warsh": 3, "card.qiraat": 500, "tafsir.al-qurtubi": 1, "riwaya_listen.warsh": 86400, "tajweed": 1, "hafiz.note": 1}'::jsonb then
    raise exception 'features merged wrongly: %', f;
  end if;
  if (select reader from public.usage_daily where device_id = d and day = today) <> 2 then
    raise exception 'base counts broken';
  end if;

  -- features ليست كائنًا: تُهمل، وتبقى بقية الأرقام.
  perform public.record_usage(d2, today, 'ios', true, '{"reader": 1}'::jsonb, 'Asia/Riyadh', null, null, '[1,2]'::jsonb);
  perform public.record_usage(d2, today, 'ios', true, '{}'::jsonb, 'Asia/Riyadh', null, null, '{"card.qiraat": 2}'::jsonb);
  if (select features from public.usage_daily where device_id = d2 and day = today) <> '{"card.qiraat": 2}'::jsonb then
    raise exception 'array features not ignored';
  end if;

  perform public.submit_content_report('device-test-0001', 'qiraat', 'القراءات', 11, 1195, 2, 74, 'warsh', 'نص', '');

  select * into r from private.usage_hafiz_daily where "اليوم" = today and "الميزة" = 'البطاقة: القراءات';
  if r."الأجهزة" <> 2 or r."المرات" <> 502 then raise exception 'daily qiraat row wrong: %', row_to_json(r); end if;
  select * into r from private.usage_hafiz_daily where "اليوم" = today and "الميزة" = 'استماع برواية ورش (دقائق)';
  if r."المرات" <> 1440 then raise exception 'listening minutes wrong: %', row_to_json(r); end if;
  if not exists (select 1 from private.usage_hafiz_daily where "اليوم" = today and "الميزة" = 'بلاغات الأخطاء' and "الأجهزة" = 1) then
    raise exception 'reports missing from daily view';
  end if;

  select * into r from private.usage_hafiz where "الميزة" = 'البطاقة: القراءات';
  if r."اليوم" <> '2 (502)' or r."آخر ٧ أيام" <> '2 (502)' then raise exception 'summary row wrong: %', row_to_json(r); end if;
  select * into r from private.usage_hafiz where "الميزة" = 'تفسير: القرطبي';
  if r."اليوم" <> '1 (1)' then raise exception 'qurtubi row wrong: %', row_to_json(r); end if;
  -- الترتيب: الروايات أولًا، ثم الاستماع، ثم البطاقة.
  if (select "الميزة" from private.usage_hafiz limit 1) <> 'المصحف برواية ورش' then raise exception 'summary order wrong'; end if;

  if has_function_privilege('anon', 'private.usage_merge_features(jsonb,jsonb)', 'execute') then raise exception 'anon can run merge'; end if;
  if not has_function_privilege('anon', 'public.record_usage(uuid,date,text,boolean,jsonb,text,text,boolean,jsonb)', 'execute') then raise exception 'anon cannot record'; end if;
  if (select count(*) from pg_proc where proname = 'record_usage') <> 1 then raise exception 'old record_usage left behind'; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
