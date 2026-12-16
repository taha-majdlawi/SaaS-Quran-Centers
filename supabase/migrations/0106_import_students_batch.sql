-- The student import sends the whole file in one call. Row by row from the website, every
-- student cost two requests (a new number, then the insert), and a Cloudflare Worker may make
-- only 50 requests per visit: the 25th student and after failed with "could not make a number".
-- SECURITY INVOKER: each insert passes the same row-level rules as before (the center's admin,
-- or the circle's teacher when allowed), and the plan-limit and national-ID triggers still run.
-- Each row is its own savepoint, so a bad row does not undo the others.

create or replace function public.import_students(p_org uuid, p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  r jsonb;
  v_stage uuid;
  v_code text;
  v_created int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_stopped boolean := false;
begin
  if not public.is_org_staff(p_org) then
    raise exception 'not authorized';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'bad rows';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      v_code := nullif(btrim(r ->> 'code'), '');
      if v_code is null then
        select stage_id into v_stage from public.circles where id = (r ->> 'circle_id')::uuid and organization_id = p_org;
        v_code := public.next_student_code(p_org, v_stage);
      end if;
      insert into public.students_profile
        (organization_id, full_name, student_code, circle_id, birth_date, phone, whatsapp, address, national_id)
      values (
        p_org,
        r ->> 'name',
        v_code,
        (r ->> 'circle_id')::uuid,
        nullif(r ->> 'birth_date', '')::date,
        nullif(r ->> 'phone', ''),
        nullif(r ->> 'whatsapp', ''),
        nullif(r ->> 'address', ''),
        nullif(r ->> 'national_id', '')
      );
      v_created := v_created + 1;
    exception when others then
      v_errors := v_errors || jsonb_build_object('line', r -> 'line', 'name', r ->> 'name', 'state', sqlstate, 'message', sqlerrm);
      -- a plan limit or a permission problem repeats for every row: stop
      if sqlstate = '42501' or sqlerrm ~ '(الحد الأقصى|حساب عرض|row-level)' then
        v_stopped := true;
        exit;
      end if;
    end;
  end loop;

  return jsonb_build_object('created', v_created, 'errors', v_errors, 'stopped', v_stopped);
end;
$$;

revoke all on function public.import_students(uuid, jsonb) from public, anon;
grant execute on function public.import_students(uuid, jsonb) to authenticated;
