-- The center's time zone was free text: "Asia/Palestine" (not a real zone) was saved and every
-- query that reads the center's local day failed (22023). Only names the database knows are
-- accepted now; the forms suggest the usual ones (Asia/Gaza, Asia/Hebron, Asia/Amman ...).

create or replace function public._org_timezone_valid()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.timezone is not null and not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'المنطقة الزمنية «%» غير معروفة. أمثلة صحيحة: Asia/Gaza، Asia/Hebron، Asia/Amman', new.timezone
      using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public._org_timezone_valid() from public, anon, authenticated;

drop trigger if exists org_timezone_valid on public.organizations;
create trigger org_timezone_valid
  before insert or update of timezone on public.organizations
  for each row execute function public._org_timezone_valid();

-- any center that already has an unknown zone falls back to Asia/Amman (the default)
update public.organizations o
   set timezone = 'Asia/Amman'
 where o.timezone is not null
   and not exists (select 1 from pg_catalog.pg_timezone_names where name = o.timezone);
