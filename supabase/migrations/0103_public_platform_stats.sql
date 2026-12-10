-- =============================================================================
-- 0103 - public_platform_stats(): the marketing page's live numbers.
--
-- The landing page shows how much the platform carries today, from the
-- database itself rather than written-in figures. Only whole-platform counts
-- leave this function: no center's name, no person, no per-center figure.
-- Suspended / cancelled centers and the local demo center are not counted.
-- =============================================================================

create or replace function public.public_platform_stats()
returns table (
  centers            integer,
  students           integer,
  teachers           integer,
  circles            integer,
  recitations        bigint,
  recitations_30d    bigint,
  attendance_records bigint,
  serd_sessions      bigint
)
language sql stable security definer set search_path = public as $$
  with live as (
    select id from public.organizations
     where status in ('trial', 'active') and slug <> 'demo'
  )
  select
    (select count(*) from live)::integer,
    (select count(*) from public.students_profile s join live l on l.id = s.organization_id where s.status = 'active')::integer,
    (select count(*) from public.organization_members m join live l on l.id = m.organization_id
      where m.role = 'teacher' and m.status = 'active')::integer,
    (select count(*) from public.circles c join live l on l.id = c.organization_id where c.status = 'active')::integer,
    (select count(*) from public.daily_achievements d join live l on l.id = d.organization_id),
    (select count(*) from public.daily_achievements d join live l on l.id = d.organization_id
      where d.created_at >= now() - interval '30 days'),
    (select count(*) from public.attendance a join live l on l.id = a.organization_id),
    (select count(*) from public.serd_sessions x join live l on l.id = x.organization_id);
$$;
revoke all on function public.public_platform_stats() from public;
grant execute on function public.public_platform_stats() to anon, authenticated;
