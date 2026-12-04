-- =============================================================================
-- 0101 - the director's assistant (inside a center's dashboard) and the platform
-- owner's assistant (admin console).
--
-- Both only read: the server builds each answer from the same functions the
-- dashboards already use, run with the caller's own session (is_org_admin /
-- is_platform_owner inside them), so the model never sees more than its user
-- could open by hand. Nothing here stores the conversations themselves; they
-- live in the user's browser tab.
--
-- What is stored is how many replies each assistant gave today, so the free
-- daily model allowance is shared fairly: one center cannot use it all.
-- `scope` is 'center:<org id>' or 'owner'; there is deliberately no
-- organization_id column - a counter is not center data, and a view-only
-- director may still ask questions.
-- =============================================================================

create table if not exists public.ai_usage (
  scope   text not null check (scope = 'owner' or scope ~ '^center:[0-9a-f-]{36}$'),
  day     date not null,
  replies integer not null default 0 check (replies >= 0),
  primary key (scope, day)
);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from public, anon, authenticated;

-- Counts one reply for the director's assistant of p_org; false when the center
-- (40 a day) or all centers together (400 a day) have used today's share.
create or replace function public.center_ai_take(p_org uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'UTC')::date; v_scope text := 'center:' || p_org::text; v_mine integer; v_all integer;
begin
  if not public.is_org_admin(p_org) then raise exception 'هذه العملية للمشرف فقط'; end if;
  select coalesce(sum(replies), 0) into v_all from public.ai_usage where day = v_day and scope like 'center:%';
  select coalesce(replies, 0) into v_mine from public.ai_usage where day = v_day and scope = v_scope;
  if coalesce(v_mine, 0) >= 40 or v_all >= 400 then return false; end if;
  insert into public.ai_usage (scope, day, replies) values (v_scope, v_day, 1)
    on conflict (scope, day) do update set replies = public.ai_usage.replies + 1;
  return true;
end;
$$;

-- The same for the platform owner's assistant (100 a day).
create or replace function public.platform_ai_take()
returns boolean language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'UTC')::date; v_n integer;
begin
  if not public.is_platform_owner() then raise exception 'غير مصرّح'; end if;
  select replies into v_n from public.ai_usage where day = v_day and scope = 'owner';
  if coalesce(v_n, 0) >= 100 then return false; end if;
  insert into public.ai_usage (scope, day, replies) values ('owner', v_day, 1)
    on conflict (scope, day) do update set replies = public.ai_usage.replies + 1;
  return true;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['center_ai_take(uuid)', 'platform_ai_take()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
