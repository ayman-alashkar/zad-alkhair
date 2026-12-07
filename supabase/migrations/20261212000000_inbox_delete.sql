-- «الإشعارات»: صاحب الحساب يحذف إشعارًا، أو كل إشعاراته (p_id فارغ). يعيد عدد غير المقروء الباقي.
create or replace function public.inbox_delete(p_id uuid default null)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := private.account_uid();
begin
  if v_uid is null then return 0; end if;
  delete from private.notifications n where n.user_id = v_uid and (p_id is null or n.id = p_id);
  return (select count(*) from private.notifications n where n.user_id = v_uid and n.read_at is null);
end;
$function$;

revoke all on function public.inbox_delete from public, anon, authenticated, service_role;
grant execute on function public.inbox_delete to authenticated;
