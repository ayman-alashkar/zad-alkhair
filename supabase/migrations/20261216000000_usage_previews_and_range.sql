-- ١) زيارات روابط المعاينة: كل رابط معاينة نطاق مستقل لا يصله ?nostats، فكان يُعدّ جهازًا جديدًا ليوم
--    واحد بمنطقة طوكيو. تُحذف الأجهزة التي هذا وصفها كلها: منطقة Asia/Tokyo، غير مثبّتة، ولم تظهر إلا
--    في يوم واحد. (الأجهزة المثبّتة أو التي عادت في أكثر من يوم تبقى.) ومن الآن لا يُعدّ إلا الموقع نفسه.
delete from public.usage_daily u
 where u.tz = 'Asia/Tokyo'
   and not u.installed
   and (select count(*) from public.usage_daily x where x.device_id = u.device_id) = 1;

-- ٢) ملخص الاستعمال لفترة تختارها:
--      select * from private.usage_between('2026-12-01');                -- من تاريخ حتى اليوم
--      select * from private.usage_between('2026-12-01', '2026-12-07');  -- بين تاريخين
--    المقاييس نفسها التي في usage_summary، والأيام بتوقيت مكة كما فيها.
create or replace function private.usage_between(p_from date, p_to date default null)
returns table ("المقياس" text, "القيمة" text)
language sql
stable
set search_path to ''
as $function$
  with t as (select p_from as since, coalesce(p_to, (now() at time zone 'Asia/Riyadh')::date) as until),
  firsts as (select device_id, min(day) as first_day from private.usage_human group by device_id),
  r as (
    select u.*, f.first_day from private.usage_human u join firsts f using (device_id), t
     where u.day between t.since and t.until
  ),
  a as (
    select count(distinct device_id) as active,
      count(distinct device_id) filter (where installed) as installed,
      count(distinct device_id) filter (where first_day >= (select since from t)) as fresh,
      count(distinct device_id) filter (where home > 0) as home,
      count(distinct device_id) filter (where quran > 0) as quran,
      count(distinct device_id) filter (where reader > 0) as reader,
      count(distinct device_id) filter (where listen > 0) as listen,
      count(distinct device_id) filter (where khatmahs > 0) as khatmahs,
      count(distinct device_id) filter (where prayer > 0) as prayer,
      count(distinct device_id) filter (where adhkar > 0) as adhkar,
      count(distinct device_id) filter (where listen_seconds > 0) as listeners,
      coalesce(sum(listen_seconds), 0) as secs,
      coalesce(sum(tayassar_seconds), 0) as tsecs
    from r
  ),
  g as (
    select string_agg(tz || ' ' || n, '، ' order by n desc, tz) as list
      from (select coalesce(tz, 'غير معروفة') as tz, count(distinct device_id) as n from r group by 1) x
  )
  select m.name, m.v
    from a cross join g cross join t
    cross join lateral (values
      (0, 'الفترة', t.since || ' — ' || t.until),
      (1, 'أجهزة نشطة', a.active::text),
      (2, 'منها مثبّت', a.installed::text),
      (3, 'منها جديدة', a.fresh::text),
      (4, '% فتحت الرئيسية', round(100.0 * a.home / nullif(a.active, 0))::text),
      (5, '% فتحت فهرس القرآن', round(100.0 * a.quran / nullif(a.active, 0))::text),
      (6, '% فتحت المصحف', round(100.0 * a.reader / nullif(a.active, 0))::text),
      (7, '% فتحت مشغّل التلاوة', round(100.0 * a.listen / nullif(a.active, 0))::text),
      (8, '% فتحت الختمات', round(100.0 * a.khatmahs / nullif(a.active, 0))::text),
      (9, '% فتحت المواقيت', round(100.0 * a.prayer / nullif(a.active, 0))::text),
      (10, '% فتحت الأذكار', round(100.0 * a.adhkar / nullif(a.active, 0))::text),
      (11, 'مستمعون', a.listeners::text),
      (12, 'دقائق الاستماع', round(a.secs / 60.0)::text),
      (13, 'متوسط دقائق المستمع', round(a.secs / 60.0 / nullif(a.listeners, 0), 1)::text),
      (14, '% ما تيسّر من الاستماع', round(100.0 * a.tsecs / nullif(a.secs, 0))::text),
      (15, 'المناطق الزمنية', g.list)
    ) as m(n, name, v)
   order by m.n;
$function$;

revoke all on function private.usage_between(date, date) from public, anon, authenticated, service_role;
