-- الحساب حُذف (من جهاز آخر): رمز الجلسة على الأجهزة الأخرى يبقى صالح التوقيع حتى ينقضي (ساعة على الأكثر)،
-- فكان الخادم يعامله حسابًا بلا بيانات، فيطلب «أكمل بياناتك» ويفشل الحفظ. صار يقول ذلك صراحة
-- ({gone:true})، فيخرج الجهاز من الحساب فورًا: عند فتح «حسابي»، وفي المزامنة كل نصف دقيقة.

create or replace function public.account_me()
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_claims jsonb := private.account_claims();
  p private.profiles%rowtype;
begin
  if v_uid is null then return null; end if;
  if not exists (select 1 from auth.users u where u.id = v_uid) then return json_build_object('gone', true); end if;
  perform private.adopt_telegram(v_uid);
  select * into p from private.profiles where user_id = v_uid;
  return json_build_object(
    'complete', p.user_id is not null,
    'first_name', coalesce(p.first_name, v_claims->'user_metadata'->>'given_name', ''),
    'family_name', coalesce(p.family_name, v_claims->'user_metadata'->>'family_name', ''),
    'birth_date', p.birth_date, 'gender', p.gender, 'nationality', p.nationality, 'phone', p.phone,
    'providers', coalesce(v_claims->'app_metadata'->'providers', '[]'::jsonb));
end;
$function$;

create or replace function public.account_pull(p_since timestamptz default null)
returns json
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null then return null; end if;
  if not exists (select 1 from auth.users u where u.id = v_uid) then return json_build_object('gone', true); end if;
  return json_build_object(
    'now', now(),
    'items', coalesce((select json_agg(json_build_object('key', d.key, 'value', d.value, 'updated_at', d.updated_at) order by d.key)
                         from private.account_data d
                        where d.user_id = v_uid and (p_since is null or d.updated_at > p_since - interval '2 minutes')), '[]'::json));
end;
$function$;
