-- Failed sign-ins, for the sign-ins the server makes itself (a center's login page, the app's
-- national-ID login, the platform owner's login). Supabase limits sign-in attempts per caller IP,
-- but there the caller is our Cloudflare Worker, so those attempts are counted here instead:
-- per account (center + what was typed) and per visitor IP (Cloudflare's cf-connecting-ip).
-- Only the server (service_role) reads or writes it.

create table if not exists public.auth_failures (
  id bigint generated always as identity primary key,
  key text not null,
  at timestamptz not null default now()
);
create index if not exists auth_failures_key_idx on public.auth_failures (key, at desc);
create index if not exists auth_failures_at_idx on public.auth_failures (at);

alter table public.auth_failures enable row level security;
revoke all on public.auth_failures from anon, authenticated;

-- Blocked: 8 failures on this account, or 40 from this IP, in the last 15 minutes.
create or replace function public.login_blocked(p_account text, p_ip text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*) from public.auth_failures
           where key = 'a:' || lower(p_account) and at > now() - interval '15 minutes') >= 8
      or (coalesce(p_ip, '') <> '' and
          (select count(*) from public.auth_failures
            where key = 'i:' || p_ip and at > now() - interval '15 minutes') >= 40);
$$;

create or replace function public.login_failed(p_account text, p_ip text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.auth_failures (key) values ('a:' || lower(left(p_account, 300)));
  if coalesce(p_ip, '') <> '' then
    insert into public.auth_failures (key) values ('i:' || left(p_ip, 64));
  end if;
  delete from public.auth_failures where at < now() - interval '1 day';
end;
$$;

-- A right password clears the account's count (not the IP's).
create or replace function public.login_succeeded(p_account text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.auth_failures where key = 'a:' || lower(p_account);
$$;

revoke all on function public.login_blocked(text, text) from public, anon, authenticated;
revoke all on function public.login_failed(text, text) from public, anon, authenticated;
revoke all on function public.login_succeeded(text) from public, anon, authenticated;
grant execute on function public.login_blocked(text, text) to service_role;
grant execute on function public.login_failed(text, text) to service_role;
grant execute on function public.login_succeeded(text) to service_role;
