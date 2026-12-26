-- =========================================================================
-- 0111_next_student_codes_batch.sql
-- The "add student" page suggests the next number for every stage of the center. It used to
-- call next_student_code once per stage, each its own round trip from the Worker: on a center
-- with many stages that is many requests per page load, which spends the Worker's CPU and wall
-- time (Cloudflare Error 1102 under quick reloads). This gives all of them in one call.
-- Same numbers as next_student_code (it is what runs for each stage), same staff-only check.
-- =========================================================================

create or replace function public.next_student_codes(org_id uuid)
returns table (stage_id uuid, code text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_staff(org_id) then
    raise exception 'not authorized';
  end if;

  return query
    select s.id, public.next_student_code(next_student_codes.org_id, s.id)
    from public.stages s
    where s.organization_id = next_student_codes.org_id
    order by s.sort_order, s.created_at, s.id;
end;
$$;

revoke all on function public.next_student_codes(uuid) from public, anon;
grant execute on function public.next_student_codes(uuid) to authenticated;
