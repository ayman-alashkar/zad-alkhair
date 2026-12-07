-- تشخيص تفعيل إشعارات التطبيق: حين يفشل على جهاز، يُرسل المرحلة ونوع الخطأ فقط (بلا بيانات شخصية)،
-- فيُعرف السبب بدل التخمين. للحساب المسجّل وحده، وعشرون تقريرًا في الساعة على الأكثر.
create or replace function public.push_failure(p_stage text, p_error text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
  v_key text;
begin
  if v_uid is null then return false; end if;
  v_key := left(md5(v_uid::text), 12);
  if (select count(*) from public.events e where e.kind = 'push_fail' and e.device = v_key and e.at > now() - interval '1 hour') >= 20 then
    return false;
  end if;
  insert into public.events (kind, device, source)
  values ('push_fail', v_key, left(coalesce(p_stage, '') || ': ' || coalesce(p_error, ''), 300));
  return true;
end;
$function$;

revoke all on function public.push_failure from public, anon, authenticated, service_role;
grant execute on function public.push_failure to authenticated;
