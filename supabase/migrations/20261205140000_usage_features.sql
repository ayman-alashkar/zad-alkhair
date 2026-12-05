-- إحصاءات ميزات القارئ الجديدة (الحافظ): الرواية المعروضة والاستماع بها، وأقسام بطاقة الكلمة
-- والتفسير المختار فيها، والتجويد، والتظليل والتعليق.
--
-- عمود features في usage_daily: { "riwaya.warsh": 3, "card.qiraat": 5, "tafsir.al-qurtubi": 2, … }
-- لكل جهاز في كل يوم، كبقية الأعمدة. المفاتيح قائمة مغلقة بنمط واحد (private.usage_feature_cap)،
-- فلا يدخل الجدول مفتاح غير معروف ولا رقم خيالي. الأجهزة القديمة لا ترسل features، فتعمل كما كانت.

alter table public.usage_daily add column features jsonb not null default '{}'::jsonb;

-- اللوحات تقرأ من usage_human بـ*؛ تُعاد لتشمل العمود الجديد (يُضاف في آخرها، والشرط كما هو).
create or replace view private.usage_human as
select * from public.usage_daily
where bot is null
  and not (
    tz = 'America/Los_Angeles'
    and not installed
    and home + prayer + khatmahs + adhkar + quran + reader + listen <= 1
  );

-- الحد الأعلى للمفتاح في اليوم، أو null إن لم يكن المفتاح من القائمة.
--   riwaya.<رواية>        فتح المصحف بهذه الرواية (حفص منها)
--   riwaya_listen.<رواية> ثواني الاستماع بتلاوة الرواية (غير حفص)
--   card.<قسم>            قسم من بطاقة الكلمة ظهر (مرة لكل فتح للبطاقة)، وcard.more لعرض «المزيد»
--   tafsir.<كتاب>         تفسير ظهر في البطاقة (مرة لكل فتح)
--   tajweed               قراءة المصحف ووضع التجويد مفعّل
--   hafiz.highlight / hafiz.note  تظليل كلمة أو كتابة تعليق
create or replace function private.usage_feature_cap(k text)
returns int
language sql
immutable
as $$
  select case
    when k ~ '^riwaya_listen\.[a-z]{1,16}$' then 86400
    when k ~ '^(riwaya\.[a-z]{1,16}|card\.[a-z0-9-]{1,24}|tafsir\.[a-z0-9-]{1,24}|tajweed|hafiz\.(highlight|note))$' then 500
  end;
$$;

-- يجمع رقمين لكل مفتاح، ويقص كلًّا إلى حده، ويهمل ما ليس من القائمة أو ليس رقمًا موجبًا.
create or replace function private.usage_merge_features(a jsonb, b jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_object_agg(key, n), '{}'::jsonb)
  from (
    select key, least(sum(v), private.usage_feature_cap(key))::int as n
    from (
      select e.key, case when jsonb_typeof(e.value) = 'number' then greatest(e.value::text::numeric, 0) else 0 end as v
      from jsonb_each(case when jsonb_typeof(a) = 'object' then a else '{}'::jsonb end) e
      union all
      select e.key, case when jsonb_typeof(e.value) = 'number' then greatest(e.value::text::numeric, 0) else 0 end
      from jsonb_each(case when jsonb_typeof(b) = 'object' then b else '{}'::jsonb end) e
    ) x
    where private.usage_feature_cap(key) is not null
    group by key
    having least(sum(v), private.usage_feature_cap(key))::int > 0
    order by key
    limit 80
  ) y;
$$;

-- record_usage بمعامل جديد p_features في آخره (اختياري). تُحذف النسخة القديمة لئلا تبقى دالتان بالاسم نفسه.
drop function public.record_usage(uuid, date, text, boolean, jsonb, text, text, boolean);

create function public.record_usage(
  p_device uuid,
  p_day date,
  p_platform text,
  p_installed boolean,
  p_counts jsonb,
  p_tz text default null,
  p_bot text default null,
  p_persisted boolean default null,
  p_features jsonb default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Riyadh')::date;
  v_platform text;
  v_tz text;
  v_bot text := nullif(left(coalesce(p_bot, ''), 32), '');
  c jsonb := coalesce(p_counts, '{}'::jsonb);
  f jsonb := private.usage_merge_features('{}'::jsonb, p_features);
begin
  if p_device is null or p_day is null then
    raise exception 'device and day required';
  end if;
  -- الجهاز يحفظ أرقام الأسبوع الأخير فقط؛ ويوم واحد للأمام يغطي اختلاف ساعة الجهاز.
  if p_day < v_today - 7 or p_day > v_today + 1 then
    raise exception 'day out of range';
  end if;
  if jsonb_typeof(c) <> 'object' then
    raise exception 'counts must be an object';
  end if;

  v_platform := case when p_platform in ('android','ios','desktop','other') then p_platform else 'other' end;
  -- اسم منطقة بصيغة IANA فقط (Asia/Damascus، America/Argentina/Buenos_Aires، UTC)؛ غيره يُهمل.
  v_tz := case when p_tz ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$' and length(p_tz) <= 64 then p_tz end;

  -- كل رقم يُقص إلى حد معقول في الطلب الواحد وفي اليوم كله، فلا تدخل أرقام خيالية.
  insert into public.usage_daily as u (
    device_id, day, platform, installed, tz, bot, persisted,
    home, prayer, khatmahs, adhkar, quran, reader, listen,
    listen_seconds, tayassar_seconds, storage_reset, pack_fresh, features
  ) values (
    p_device, p_day, v_platform, coalesce(p_installed, false), v_tz, v_bot, p_persisted,
    least(greatest(coalesce((c->>'home')::numeric, 0), 0), 500)::int,
    least(greatest(coalesce((c->>'prayer')::numeric, 0), 0), 500)::int,
    least(greatest(coalesce((c->>'khatmahs')::numeric, 0), 0), 500)::int,
    least(greatest(coalesce((c->>'adhkar')::numeric, 0), 0), 500)::int,
    least(greatest(coalesce((c->>'quran')::numeric, 0), 0), 500)::int,
    least(greatest(coalesce((c->>'reader')::numeric, 0), 0), 500)::int,
    least(greatest(coalesce((c->>'listen')::numeric, 0), 0), 500)::int,
    least(greatest(coalesce((c->>'listen_seconds')::numeric, 0), 0), 86400)::int,
    least(greatest(coalesce((c->>'tayassar_seconds')::numeric, 0), 0), 86400)::int,
    least(greatest(coalesce((c->>'storage_reset')::numeric, 0), 0), 20)::int,
    least(greatest(coalesce((c->>'pack_fresh')::numeric, 0), 0), 20)::int,
    f
  )
  on conflict (device_id, day) do update set
    platform = excluded.platform,
    installed = u.installed or excluded.installed,
    tz = coalesce(excluded.tz, u.tz),
    bot = coalesce(excluded.bot, u.bot),
    persisted = coalesce(excluded.persisted, u.persisted),
    home = least(u.home + excluded.home, 500),
    prayer = least(u.prayer + excluded.prayer, 500),
    khatmahs = least(u.khatmahs + excluded.khatmahs, 500),
    adhkar = least(u.adhkar + excluded.adhkar, 500),
    quran = least(u.quran + excluded.quran, 500),
    reader = least(u.reader + excluded.reader, 500),
    listen = least(u.listen + excluded.listen, 500),
    listen_seconds = least(u.listen_seconds + excluded.listen_seconds, 86400),
    tayassar_seconds = least(u.tayassar_seconds + excluded.tayassar_seconds, 86400),
    storage_reset = least(u.storage_reset + excluded.storage_reset, 20),
    pack_fresh = least(u.pack_fresh + excluded.pack_fresh, 20),
    features = private.usage_merge_features(u.features, excluded.features),
    updated_at = now();
end;
$$;

revoke all on function public.record_usage from public, anon, authenticated, service_role;
grant execute on function public.record_usage to anon, authenticated, service_role;
revoke all on function private.usage_feature_cap from public, anon, authenticated, service_role;
revoke all on function private.usage_merge_features from public, anon, authenticated, service_role;

-- أسماء المفاتيح بالعربية وترتيبها في اللوحتين. مفتاح لا اسم له يظهر كما هو في آخرها.
create or replace view private.usage_feature_names as
select * from (values
  (100, 'riwaya.hafs', 'المصحف برواية حفص'),
  (101, 'riwaya.qalun', 'المصحف برواية قالون'),
  (102, 'riwaya.warsh', 'المصحف برواية ورش'),
  (103, 'riwaya.bazzi', 'المصحف برواية البزي'),
  (104, 'riwaya.qunbul', 'المصحف برواية قنبل'),
  (105, 'riwaya.duri', 'المصحف برواية الدوري عن أبي عمرو'),
  (106, 'riwaya.susi', 'المصحف برواية السوسي'),
  (107, 'riwaya.hisham', 'المصحف برواية هشام'),
  (108, 'riwaya.dhakwan', 'المصحف برواية ابن ذكوان'),
  (109, 'riwaya.shubah', 'المصحف برواية شعبة'),
  (110, 'riwaya.khalaf', 'المصحف برواية خلف عن حمزة'),
  (111, 'riwaya.khallad', 'المصحف برواية خلاد'),
  (112, 'riwaya.harith', 'المصحف برواية أبي الحارث'),
  (113, 'riwaya.durik', 'المصحف برواية الدوري عن الكسائي'),
  (114, 'riwaya.wardan', 'المصحف برواية ابن وردان'),
  (115, 'riwaya.jammaz', 'المصحف برواية ابن جماز'),
  (116, 'riwaya.ruwais', 'المصحف برواية رويس'),
  (117, 'riwaya.rawh', 'المصحف برواية روح'),
  (118, 'riwaya.ishaq', 'المصحف برواية إسحاق'),
  (119, 'riwaya.idris', 'المصحف برواية إدريس'),
  (201, 'riwaya_listen.qalun', 'استماع برواية قالون'),
  (202, 'riwaya_listen.warsh', 'استماع برواية ورش'),
  (203, 'riwaya_listen.bazzi', 'استماع برواية البزي'),
  (204, 'riwaya_listen.qunbul', 'استماع برواية قنبل'),
  (205, 'riwaya_listen.duri', 'استماع برواية الدوري عن أبي عمرو'),
  (206, 'riwaya_listen.susi', 'استماع برواية السوسي'),
  (207, 'riwaya_listen.hisham', 'استماع برواية هشام'),
  (208, 'riwaya_listen.dhakwan', 'استماع برواية ابن ذكوان'),
  (209, 'riwaya_listen.shubah', 'استماع برواية شعبة'),
  (210, 'riwaya_listen.khalaf', 'استماع برواية خلف عن حمزة'),
  (211, 'riwaya_listen.khallad', 'استماع برواية خلاد'),
  (212, 'riwaya_listen.harith', 'استماع برواية أبي الحارث'),
  (213, 'riwaya_listen.durik', 'استماع برواية الدوري عن الكسائي'),
  (214, 'riwaya_listen.wardan', 'استماع برواية ابن وردان'),
  (215, 'riwaya_listen.jammaz', 'استماع برواية ابن جماز'),
  (216, 'riwaya_listen.ruwais', 'استماع برواية رويس'),
  (217, 'riwaya_listen.rawh', 'استماع برواية روح'),
  (218, 'riwaya_listen.ishaq', 'استماع برواية إسحاق'),
  (219, 'riwaya_listen.idris', 'استماع برواية إدريس'),
  (300, 'card.qiraat', 'البطاقة: القراءات'),
  (301, 'card.meaning', 'البطاقة: معنى الكلمة'),
  (302, 'card.sarf', 'البطاقة: تصريف الكلمة'),
  (303, 'card.irab', 'البطاقة: إعراب الكلمة'),
  (304, 'card.mutashabihat', 'البطاقة: المتشابهات'),
  (305, 'card.tafsir', 'البطاقة: التفسير'),
  (306, 'card.ayah-irab', 'البطاقة: إعراب الآية'),
  (307, 'card.ayah-sarf', 'البطاقة: تصريف الآية'),
  (308, 'card.nuzool', 'البطاقة: أسباب النزول'),
  (309, 'card.ayah-count', 'البطاقة: علامة الآية'),
  (310, 'card.page-surah', 'البطاقة: الفوائد والمقاصد'),
  (311, 'card.more', 'البطاقة: «المزيد»'),
  (400, 'tafsir.al-wajeez', 'تفسير: الوجيز'),
  (401, 'tafsir.al-mukhtasar', 'تفسير: المختصر'),
  (402, 'tafsir.al-saadi', 'تفسير: السعدي'),
  (403, 'tafsir.al-baghawi', 'تفسير: البغوي'),
  (404, 'tafsir.al-qurtubi', 'تفسير: القرطبي'),
  (500, 'tajweed', 'القراءة بوضع التجويد'),
  (600, 'hafiz.highlight', 'تظليل كلمة'),
  (601, 'hafiz.note', 'تعليق على كلمة')
) as t(n, key, name);

-- كل ميزة في كل يوم: عدد الأجهزة التي استعملتها، ومرات استعمالها (والاستماع بالدقائق).
-- وبلاغات الأخطاء من جدولها (الجهاز فيه مجزّأ، فيُعدّ بلا معرفة صاحبه).
create or replace view private.usage_hafiz_daily as
with rows as (
  select u.day, u.device_id::text as device, e.key, e.value::text::int as v
  from private.usage_human u, jsonb_each(u.features) e
  union all
  select (r.created_at at time zone 'Asia/Riyadh')::date, r.device_hash, 'reports', 1
  from private.content_reports r
)
select
  r.day as "اليوم",
  coalesce(n.name, case when r.key = 'reports' then 'بلاغات الأخطاء' else r.key end)
    || case when r.key like 'riwaya_listen.%' then ' (دقائق)' else '' end as "الميزة",
  count(distinct r.device) as "الأجهزة",
  case when r.key like 'riwaya_listen.%' then round(sum(r.v) / 60.0) else sum(r.v) end as "المرات"
from rows r
left join private.usage_feature_names n on n.key = r.key
group by r.day, r.key, n.n, n.name
order by r.day desc, coalesce(n.n, case when r.key = 'reports' then 700 else 999 end), r.key;

-- الملخص بصيغة usage_summary: لكل ميزة عدد الأجهزة اليوم وفي آخر ٧ أيام و٣٠ يومًا،
-- مع المجموع بين قوسين (مرات، أو دقائق للاستماع).
create or replace view private.usage_hafiz as
with t as (select (now() at time zone 'Asia/Riyadh')::date as d),
rows as (
  select u.day, u.device_id::text as device, e.key, e.value::text::int as v
  from private.usage_human u, jsonb_each(u.features) e, t
  where u.day > t.d - 30
  union all
  select (r.created_at at time zone 'Asia/Riyadh')::date, r.device_hash, 'reports', 1
  from private.content_reports r, t
  where (r.created_at at time zone 'Asia/Riyadh')::date > t.d - 30
),
agg as (
  select r.key,
    count(distinct r.device) filter (where r.day = t.d) as d1,
    count(distinct r.device) filter (where r.day > t.d - 7) as d7,
    count(distinct r.device) as d30,
    coalesce(sum(r.v) filter (where r.day = t.d), 0) as s1,
    coalesce(sum(r.v) filter (where r.day > t.d - 7), 0) as s7,
    sum(r.v) as s30
  from rows r, t
  group by r.key
),
fmt as (
  select a.*,
    case when a.key like 'riwaya_listen.%' then 60.0 else 1 end as unit
  from agg a
)
select
  coalesce(n.name, case when f.key = 'reports' then 'بلاغات الأخطاء' else f.key end) as "الميزة",
  f.d1 || ' (' || round(f.s1 / f.unit) || ')' as "اليوم",
  f.d7 || ' (' || round(f.s7 / f.unit) || ')' as "آخر ٧ أيام",
  f.d30 || ' (' || round(f.s30 / f.unit) || ')' as "آخر ٣٠ يومًا"
from fmt f
left join private.usage_feature_names n on n.key = f.key
order by coalesce(n.n, case when f.key = 'reports' then 700 else 999 end), f.key;
