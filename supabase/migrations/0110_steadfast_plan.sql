-- =========================================================================
-- 0110_steadfast_plan.sql
-- «خطة تعزيز الصمود»: the plan for the centers of the Gaza Strip.
--   * Two free months, then a small operating fee ($7 a month), up to 500
--     students and 25 teachers. Every number is edited in the console: the
--     price and the limits with the other plans, the free months and the
--     open/closed switch in platform_settings.
--   * It is never sold directly: a center's admin applies, the platform owner
--     approves. Nobody can grant it by themselves - where a visitor connects
--     from only decides who is SHOWN the offer, never who gets it.
--   * Nothing new decides when a center is locked. An approval writes the same
--     subscriptions row a confirmed payment writes (0066/0072), with status
--     'trialing' while the months are free; _billing_state, the grace period
--     and the fall-back to the free plan work on it unchanged.
-- Additive only: one table, new functions, and three existing functions
-- replaced with one extra condition each (marked "0110").
-- =========================================================================

-- ---------------------------------------------------------------------
-- 1. the plan and its settings
-- ---------------------------------------------------------------------
insert into public.plans (code, name, price_cents, yearly_price_cents, currency, limits, features, is_active) values
  ('steadfast', 'خطة تعزيز الصمود', 700, null, 'USD', '{"max_students": 500, "max_teachers": 25}', '{}', true)
on conflict (code) do nothing;

insert into public.platform_settings (key, value)
select 'steadfast_plan_id', id::text from public.plans where code = 'steadfast'
on conflict (key) do nothing;
insert into public.platform_settings (key, value) values ('steadfast_open', 'true'), ('steadfast_free_months', '2')
on conflict (key) do nothing;

-- by its id (like the free plan), so renaming its code in the console breaks nothing
create or replace function public._steadfast_plan_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.id from public.plans p
  where p.id = nullif(public._platform_setting('steadfast_plan_id', ''), '')::uuid and p.is_active;
$$;

create or replace function public._steadfast_months()
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(nullif(public._platform_setting('steadfast_free_months', '2'), '')::integer, 2);
$$;

-- ---------------------------------------------------------------------
-- 2. applications
-- ---------------------------------------------------------------------
create table public.steadfast_applications (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  area            text not null check (area in ('north', 'gaza', 'middle', 'khan_younis', 'rafah', 'other')),
  address         text not null check (char_length(address) between 3 and 200),
  phone           text not null check (char_length(phone) between 7 and 30),
  students_count  integer not null check (students_count between 0 and 100000),
  teachers_count  integer not null check (teachers_count between 0 and 10000),
  note            text check (note is null or char_length(note) <= 1000),
  -- the country the request came from, as the site saw it: a hint for the owner, not a proof
  seen_country    text check (seen_country is null or seen_country ~ '^[A-Z0-9]{2}$'),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by    uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  reviewed_by     uuid references auth.users (id) on delete set null,
  reviewed_at     timestamptz,
  review_note     text,
  free_months     integer not null default 0 check (free_months >= 0),
  free_until      timestamptz
);
create index steadfast_applications_org_idx on public.steadfast_applications (organization_id, created_at desc);
create index steadfast_applications_status_idx on public.steadfast_applications (status, created_at desc);
-- one open request, and one grant, per center - held by the database, not only by the functions
create unique index steadfast_applications_one_pending on public.steadfast_applications (organization_id) where status = 'pending';
create unique index steadfast_applications_one_grant on public.steadfast_applications (organization_id) where status = 'approved';

alter table public.steadfast_applications enable row level security;
create policy "steadfast_applications_select_admin" on public.steadfast_applications for select to authenticated using (public.is_org_admin(organization_id));
revoke all on public.steadfast_applications from anon, authenticated;
grant select on public.steadfast_applications to authenticated;
-- Deliberately WITHOUT a_deny_readonly_write, like billing_requests (0066): a center locked for
-- non-payment is exactly the one that may need this plan. Writes are RPC-only (see invariants.sql).

create or replace function public._steadfast_granted(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.steadfast_applications where organization_id = p_org and status = 'approved');
$$;

-- may this center see and pay for the plan? approved, or put on it by the owner by hand
create or replace function public._steadfast_allowed(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._steadfast_granted(p_org)
      or exists (select 1 from public.organizations where id = p_org and plan_id = public._steadfast_plan_id());
$$;

-- the center's running free period, or null
create or replace function public._steadfast_free_until(p_org uuid)
returns timestamptz language sql stable security definer set search_path = public as $$
  select max(current_period_end) from public.subscriptions
   where organization_id = p_org and plan_id = public._steadfast_plan_id() and status = 'trialing' and current_period_end > now();
$$;

-- ---------------------------------------------------------------------
-- 3. the offer (what the public page says; read by the site's server only)
-- ---------------------------------------------------------------------
create or replace function public.steadfast_offer()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'open', public._platform_setting('steadfast_open', 'false') = 'true',
    'name', p.name, 'price_cents', p.price_cents, 'currency', p.currency,
    'max_students', nullif(p.limits ->> 'max_students', '')::integer,
    'max_teachers', nullif(p.limits ->> 'max_teachers', '')::integer,
    'free_months', public._steadfast_months())
  from public.plans p where p.id = public._steadfast_plan_id();
$$;

-- ---------------------------------------------------------------------
-- 4. the center's admin: see, apply, withdraw
-- ---------------------------------------------------------------------
create or replace function public.steadfast_overview(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_admin(p_org) then raise exception 'هذه الصفحة للمشرف فقط'; end if;
  return jsonb_build_object(
    'offer', public.steadfast_offer(),
    'plan_id', public._steadfast_plan_id(),
    'granted', public._steadfast_granted(p_org),
    'free_until', public._steadfast_free_until(p_org),
    'phone', (select phone from public.profiles where id = auth.uid()),
    'usage', public._org_usage(p_org),
    'application', (select to_jsonb(a) - 'requested_by' - 'reviewed_by' - 'seen_country' from public.steadfast_applications a
                     where a.organization_id = p_org order by a.created_at desc limit 1));
end;
$$;

create or replace function public.steadfast_apply(
  p_org uuid, p_area text, p_address text, p_phone text, p_students integer, p_teachers integer,
  p_note text default null, p_country text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_status text; v_address text := btrim(coalesce(p_address, '')); v_phone text := btrim(coalesce(p_phone, ''));
begin
  if not public.is_org_admin(p_org) then raise exception 'هذه العملية للمشرف فقط'; end if;
  -- a viewing account may not apply; a LOCKED center may
  if public._account_read_only(p_org) then raise exception 'هذا حساب عرض — البيانات للاطّلاع فقط' using errcode = 'insufficient_privilege'; end if;
  if public._steadfast_plan_id() is null or public._platform_setting('steadfast_open', 'false') <> 'true' then raise exception 'التقديم على هذه الخطة مغلق حاليًا'; end if;
  select status into v_status from public.organizations where id = p_org;
  if v_status in ('suspended', 'cancelled') then raise exception 'المركز موقوف — تواصل مع إدارة المنصة'; end if;
  if public._steadfast_granted(p_org) then raise exception 'حصل مركزكم على هذه الخطة من قبل — تواصل مع إدارة المنصة لأي تمديد'; end if;
  if p_area is null or p_area not in ('north', 'gaza', 'middle', 'khan_younis', 'rafah', 'other') then raise exception 'اختر المنطقة'; end if;
  if char_length(v_address) < 3 then raise exception 'اكتب عنوان المركز'; end if;
  if v_phone !~ '^\+?[0-9][0-9 ()-]{6,24}$' then raise exception 'اكتب رقم جوال صحيحًا'; end if;
  if p_students is null or p_students < 0 or p_students > 100000 then raise exception 'اكتب عدد الطلاب'; end if;
  if p_teachers is null or p_teachers < 0 or p_teachers > 10000 then raise exception 'اكتب عدد المعلمين'; end if;
  begin
    insert into public.steadfast_applications (organization_id, area, address, phone, students_count, teachers_count, note, seen_country, requested_by)
    values (p_org, p_area, left(v_address, 200), v_phone, p_students, p_teachers,
            nullif(left(btrim(coalesce(p_note, '')), 1000), ''),
            case when upper(coalesce(p_country, '')) ~ '^[A-Z0-9]{2}$' then upper(p_country) end, auth.uid())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'طلبكم قيد المراجعة — انتظروا الرد أو ألغوه أولًا';
  end;
  insert into public.audit_log (organization_id, actor_id, action, entity_table, entity_id, diff)
  values (p_org, auth.uid(), 'insert', 'steadfast_applications', v_id, jsonb_build_object('area', p_area, 'students', p_students, 'teachers', p_teachers));
  return v_id;
end;
$$;

create or replace function public.steadfast_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a public.steadfast_applications;
begin
  select * into a from public.steadfast_applications where id = p_id for update;
  if not found or not public.is_org_admin(a.organization_id) then raise exception 'الطلب غير موجود'; end if;
  if public._account_read_only(a.organization_id) then raise exception 'هذا حساب عرض — البيانات للاطّلاع فقط' using errcode = 'insufficient_privilege'; end if;
  if a.status <> 'pending' then raise exception 'لا يمكن إلغاء طلب تمت مراجعته'; end if;
  update public.steadfast_applications set status = 'cancelled' where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. granting free months (approval, and any later extension)
-- ---------------------------------------------------------------------
-- The same row _billing_apply (0072) writes for a payment, and the same rules: added after a
-- period still running, never lifts a suspension the owner imposed.
create or replace function public._steadfast_grant(p_org uuid, p_months integer)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_plan uuid := public._steadfast_plan_id(); v_status text; v_start timestamptz; v_end timestamptz; v_sub uuid;
begin
  if v_plan is null then raise exception 'خطة تعزيز الصمود غير فعّالة — فعّلها من «الخطط والحدود»'; end if;
  if p_months is null or p_months < 1 or p_months > 24 then raise exception 'عدد الأشهر من 1 إلى 24'; end if;
  select status into v_status from public.organizations where id = p_org for update;
  if v_status is null then raise exception 'المركز غير موجود'; end if;
  if v_status in ('suspended', 'cancelled') then raise exception 'المركز موقوف أو ملغى — ارفع الإيقاف أولًا من صفحة المركز'; end if;
  if not public._fits_plan(p_org, v_plan) then raise exception 'عدد طلاب المركز أو معلميه أكبر من حدود الخطة'; end if;

  select greatest(now(), coalesce(max(current_period_end), now())) into v_start
    from public.subscriptions where organization_id = p_org and status in ('active', 'trialing', 'past_due');
  v_end := v_start + make_interval(months => p_months);

  select id into v_sub from public.subscriptions where organization_id = p_org and billing_provider = 'manual' order by created_at desc limit 1;
  if v_sub is null then
    insert into public.subscriptions (organization_id, plan_id, billing_provider, status, current_period_end)
    values (p_org, v_plan, 'manual', 'trialing', v_end);
  else
    update public.subscriptions set plan_id = v_plan, status = 'trialing', current_period_end = v_end, updated_at = now() where id = v_sub;
  end if;
  update public.organizations set status = 'active', plan_id = v_plan, updated_at = now() where id = p_org;
  return v_end;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. platform owner: list, decide, extend, settings
-- ---------------------------------------------------------------------
create or replace function public.platform_steadfast_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._plat_guard();
  return jsonb_build_object(
    'offer', public.steadfast_offer(),
    'plan_id', public._steadfast_plan_id(),
    'pending', (select count(*) from public.steadfast_applications where status = 'pending'),
    'approved', (select count(*) from public.steadfast_applications where status = 'approved'),
    'rows', coalesce((select jsonb_agg(x order by (x ->> 'status' = 'pending') desc, x ->> 'created_at' desc) from (
      select to_jsonb(a) - 'requested_by' - 'reviewed_by' || jsonb_build_object(
               'org_name', o.name, 'org_slug', o.slug, 'org_created_at', o.created_at, 'requested_by', pr.full_name,
               'billing', public._billing_state(o.id), 'usage', public._org_usage(o.id),
               'free_running', public._steadfast_free_until(o.id)) as x
        from public.steadfast_applications a
        join public.organizations o on o.id = a.organization_id
        left join public.profiles pr on pr.id = a.requested_by
       where a.status <> 'cancelled'
       order by (a.status = 'pending') desc, a.created_at desc limit 300) q), '[]'::jsonb));
end;
$$;

create or replace function public.platform_steadfast_pending_count()
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  perform public._plat_guard();
  return (select count(*)::integer from public.steadfast_applications where status = 'pending');
end;
$$;

create or replace function public.platform_steadfast_review(p_id uuid, p_decision text, p_note text default null, p_months integer default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.steadfast_applications; v_months integer := coalesce(p_months, public._steadfast_months()); v_end timestamptz; v_day text;
        v_note text := nullif(left(btrim(coalesce(p_note, '')), 500), '');
begin
  perform public._plat_guard();
  select * into a from public.steadfast_applications where id = p_id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if a.status <> 'pending' then raise exception 'تمت مراجعة هذا الطلب مسبقًا'; end if;
  if p_decision = 'approve' then
    v_end := public._steadfast_grant(a.organization_id, v_months);
    v_day := to_char(v_end, 'YYYY-MM-DD');
    update public.steadfast_applications set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note,
           free_months = v_months, free_until = v_end where id = p_id;
    perform public._notify(a.organization_id, public._org_admins(a.organization_id), 'billing_reminder',
      '🌿 تمت الموافقة على طلبكم: خطة تعزيز الصمود', 'مركزكم على الخطة مجانًا حتى ' || v_day || '. بارك الله في جهودكم', p_id,
      jsonb_build_object('_i18n', public._i18n_tb(
        '🌿 Your request was approved: the Steadfastness plan', 'Your center is on the plan for free until ' || v_day || '. May Allah bless your work',
        '🌿 Başvurunuz onaylandı: Direnci Güçlendirme planı', 'Merkeziniz ' || v_day || ' tarihine kadar planı ücretsiz kullanıyor. Allah emeğinizi bereketlendirsin',
        '🌿 Votre demande est acceptée : la formule Résilience', 'Votre centre en profite gratuitement jusqu’au ' || v_day || '. Qu’Allah bénisse vos efforts')), true);
  elsif p_decision = 'reject' then
    if v_note is null then raise exception 'اكتب سبب الرفض ليظهر للمركز'; end if;
    update public.steadfast_applications set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note where id = p_id;
    perform public._notify(a.organization_id, public._org_admins(a.organization_id), 'billing_reminder',
      'لم يُقبل طلب خطة تعزيز الصمود', v_note, p_id,
      jsonb_build_object('_i18n', public._i18n_tb(
        'Your request for the Steadfastness plan was not accepted', v_note,
        'Direnci Güçlendirme planı başvurunuz kabul edilmedi', v_note,
        'Votre demande pour la formule Résilience n’a pas été acceptée', v_note)), true);
  else
    raise exception 'قرار غير معروف';
  end if;
  perform public._plat_log('review_steadfast', a.organization_id::text, jsonb_build_object('application', p_id, 'decision', p_decision, 'months', case when p_decision = 'approve' then v_months end));
end;
$$;

-- more free months for an approved center that cannot pay the fee
create or replace function public.platform_steadfast_extend(p_id uuid, p_months integer)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare a public.steadfast_applications; v_end timestamptz; v_day text;
begin
  perform public._plat_guard();
  select * into a from public.steadfast_applications where id = p_id for update;
  if not found or a.status <> 'approved' then raise exception 'التمديد للمراكز المقبولة فقط'; end if;
  v_end := public._steadfast_grant(a.organization_id, p_months);
  v_day := to_char(v_end, 'YYYY-MM-DD');
  update public.steadfast_applications set free_months = free_months + p_months, free_until = v_end where id = p_id;
  perform public._notify(a.organization_id, public._org_admins(a.organization_id), 'billing_reminder',
    '🌿 مُدّدت فترتكم المجانية', 'خطة تعزيز الصمود مجانية لمركزكم حتى ' || v_day, p_id,
    jsonb_build_object('_i18n', public._i18n_tb(
      '🌿 Your free period was extended', 'The Steadfastness plan is free for your center until ' || v_day,
      '🌿 Ücretsiz süreniz uzatıldı', 'Direnci Güçlendirme planı merkeziniz için ' || v_day || ' tarihine kadar ücretsiz',
      '🌿 Votre période gratuite est prolongée', 'La formule Résilience est gratuite pour votre centre jusqu’au ' || v_day)), true);
  perform public._plat_log('extend_steadfast', a.organization_id::text, jsonb_build_object('application', p_id, 'months', p_months));
  return v_end;
end;
$$;

create or replace function public.platform_steadfast_settings(p_open boolean, p_months integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._plat_guard();
  if p_months is null or p_months < 1 or p_months > 24 then raise exception 'عدد الأشهر من 1 إلى 24'; end if;
  insert into public.platform_settings (key, value) values
    ('steadfast_open', case when coalesce(p_open, false) then 'true' else 'false' end), ('steadfast_free_months', p_months::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  perform public._plat_log('steadfast_settings', null, jsonb_build_object('open', p_open, 'months', p_months));
end;
$$;

-- ---------------------------------------------------------------------
-- 7. the three existing functions, each with its one extra condition
-- ---------------------------------------------------------------------
-- (0067) the center's price list
create or replace function public.billing_overview(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_admin(p_org) then raise exception 'هذه الصفحة للمشرف فقط'; end if;
  return jsonb_build_object(
    'billing', public._billing_state(p_org),
    'usage', public._org_usage(p_org),
    'org_status', (select status from public.organizations where id = p_org),
    'current_plan', (select jsonb_build_object('id', p.id, 'name', p.name) from public.organizations o join public.plans p on p.id = o.plan_id where o.id = p_org),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_cents', p.price_cents, 'yearly_price_cents', p.yearly_price_cents,
                         'currency', p.currency, 'limits', p.limits, 'is_free', p.id = public._free_plan_id()) order by p.price_cents)
                       from public.plans p where p.is_active
                         -- 0110: only for the centers it was granted to
                         and (p.id is distinct from public._steadfast_plan_id() or public._steadfast_allowed(p_org))), '[]'::jsonb),
    'instructions', nullif(public._platform_setting('billing_instructions', ''), ''),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'plan', p.name, 'period', r.period, 'amount_cents', r.amount_cents, 'currency', r.currency,
                            'method', r.method, 'reference', r.reference, 'status', r.status, 'created_at', r.created_at, 'review_note', r.review_note,
                            'period_start', r.period_start, 'period_end', r.period_end) order by r.created_at desc)
                          from (select * from public.billing_requests where organization_id = p_org order by created_at desc limit 20) r
                          join public.plans p on p.id = r.plan_id), '[]'::jsonb));
end;
$$;

-- (0067) reporting a payment
create or replace function public.billing_submit_request(p_org uuid, p_plan uuid, p_period text, p_method text, p_reference text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare pl public.plans; v_amount integer; v_id uuid;
begin
  if not public.is_org_admin(p_org) then raise exception 'هذه العملية للمشرف فقط'; end if;
  if public._account_read_only(p_org) then raise exception 'هذا حساب عرض — البيانات للاطّلاع فقط' using errcode = 'insufficient_privilege'; end if;
  if p_period not in ('monthly', 'yearly') then raise exception 'اختر المدة'; end if;
  if p_method not in ('bank_transfer', 'wallet', 'cash', 'other') then raise exception 'اختر طريقة الدفع'; end if;
  select * into pl from public.plans where id = p_plan and is_active;
  if not found then raise exception 'الخطة غير متاحة'; end if;
  if p_plan = public._free_plan_id() then raise exception 'الخطة المجانية لا تحتاج دفعًا'; end if;
  -- 0110: by approval only
  if p_plan = public._steadfast_plan_id() and not public._steadfast_allowed(p_org) then raise exception 'هذه الخطة بموافقة إدارة المنصة — قدّم طلبها أولًا'; end if;
  v_amount := case p_period when 'monthly' then pl.price_cents else pl.yearly_price_cents end;
  if v_amount is null then raise exception 'هذه الخطة غير متاحة بالدفع السنوي'; end if;
  if exists (select 1 from public.billing_requests where organization_id = p_org and status = 'pending') then
    raise exception 'لديك طلب دفع قيد المراجعة — انتظر تأكيده أو ألغِه أولًا';
  end if;
  insert into public.billing_requests (organization_id, plan_id, period, amount_cents, currency, method, reference, note, requested_by)
  values (p_org, p_plan, p_period, v_amount, pl.currency, p_method,
          nullif(left(btrim(coalesce(p_reference, '')), 120), ''), nullif(left(btrim(coalesce(p_note, '')), 500), ''), auth.uid())
  returning id into v_id;
  insert into public.audit_log (organization_id, actor_id, action, entity_table, entity_id, diff)
  values (p_org, auth.uid(), 'insert', 'billing_requests', v_id, jsonb_build_object('plan', pl.code, 'period', p_period, 'amount_cents', v_amount));
  return v_id;
end;
$$;

-- (0080) the daily reminders
create or replace function public.send_billing_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare o record; b jsonb; u jsonb; v_days integer; v_n integer := 0; v_what text; v_staff uuid[]; v_admins uuid[];
        v_free uuid := public._free_plan_id(); v_free_name text; v_left integer; v_key text; v_trial boolean; v_max text;
        v_free_en text; v_free_tr text; v_free_fr text; v_until text;
        v_gift timestamptz; v_fee text; -- 0110
begin
  if public._platform_setting('billing_enforce', 'false') <> 'true' then return 0; end if;
  select name into v_free_name from public.plans where id = v_free;
  -- the ladder's own name in each language, unless the owner renamed the plan
  v_free_en := case when coalesce(v_free_name, 'بذرة') = 'بذرة' then 'Seed' else v_free_name end;
  v_free_tr := case when coalesce(v_free_name, 'بذرة') = 'بذرة' then 'Tohum' else v_free_name end;
  v_free_fr := case when coalesce(v_free_name, 'بذرة') = 'بذرة' then 'Graine' else v_free_name end;
  -- 0110: the operating fee as it stands in the console, e.g. $7
  select case when currency = 'USD' then '$' else '' end || trim(trailing '.' from trim(trailing '0' from to_char(price_cents / 100.0, 'FM999990.00'))) || case when currency = 'USD' then '' else ' ' || currency end
    into v_fee from public.plans where id = public._steadfast_plan_id();
  for o in select id from public.organizations where status in ('trial', 'active') loop
    b := public._billing_state(o.id);
    u := public._org_usage(o.id);
    v_staff := public._org_staff_users(o.id);
    v_admins := public._org_admins(o.id);
    v_days := (b ->> 'days_left')::integer;
    v_trial := b ->> 'kind' = 'trial';
    v_what := case b ->> 'kind' when 'trial' then 'الفترة التجريبية' else 'اشتراك المركز' end;

    -- 0110: the free months of the Gaza plan have their own words: nothing is lost, a small fee starts
    v_gift := public._steadfast_free_until(o.id);
    if v_gift is not null and b ->> 'state' = 'active' then
      if v_days in (14, 7, 3, 1) then
        v_until := to_char(v_gift, 'YYYY-MM-DD');
        perform public._notify(o.id, v_admins, 'billing_reminder',
          '🌿 تنتهي أشهركم المجانية في ' || v_until,
          'بعدها رسوم تشغيلية بسيطة: ' || v_fee || ' شهريًا، تساعد في تغطية تكاليف الخوادم واستمرار الخدمة. تُدفع من «الاشتراك والدفع»، وإن تعذّر الدفع فراسلونا لننظر في إعفائكم أو تمديد المدة',
          null, jsonb_build_object('_i18n', public._i18n_tb(
            '🌿 Your free months end on ' || v_until,
            'After that, a small operating fee of ' || v_fee || ' a month helps cover the servers and keep the service running. Pay it in “Subscription & payment”; if you cannot, write to us and we will look into a waiver or more time',
            '🌿 Ücretsiz aylarınız ' || v_until || ' tarihinde bitiyor',
            'Sonrasında aylık ' || v_fee || ' tutarındaki küçük işletme ücreti sunucu giderlerine ve hizmetin sürmesine katkı sağlar. “Abonelik ve ödeme” bölümünden ödenir; ödeyemiyorsanız bize yazın, muafiyet ya da ek süre için değerlendirelim',
            '🌿 Vos mois gratuits se terminent le ' || v_until,
            'Ensuite, de petits frais de fonctionnement de ' || v_fee || ' par mois aident à couvrir les serveurs et à maintenir le service. À régler dans « Abonnement et paiement » ; si c’est impossible, écrivez-nous : nous étudierons une exonération ou un délai')),
          true, 'billing|' || o.id || '|' || (b ->> 'until') || '|' || v_days);
        v_n := v_n + 1;
      end if;
    -- a) expiry ahead: 60 / 30 / 7 / 3 / 1 day(s)
    elsif b ->> 'state' in ('trial', 'active') and v_days in (60, 30, 7, 3, 1) then
      perform public._notify(o.id, v_staff, 'billing_reminder',
        '🌿 ' || case b ->> 'kind' when 'trial' then 'تنتهي ' else 'ينتهي ' end || v_what || ' خلال '
          || case v_days when 60 then 'شهرين' when 30 then 'شهر' when 1 then 'يوم واحد' else v_days || ' أيام' end,
        case when b ->> 'kind' = 'trial' then 'اسقِ غرستك لتكبر: اختر خطتك من «الاشتراك والدفع». '
             else 'اسقِ بستانك قبل أن يعطش: جدّد من «الاشتراك والدفع». ' end
          || case when v_free is not null then 'وإلا عاد المركز إلى خطة «' || coalesce(v_free_name, 'بذرة') || '» المجانية إن كان حجمه يناسبها، أو صار للقراءة فقط'
                  else 'وإلا صار المركز للقراءة فقط' end,
        null, jsonb_build_object('_i18n', public._i18n_tb(
          '🌿 ' || case when v_trial then 'The trial ends' else 'The center’s subscription ends' end || ' in '
            || case v_days when 60 then 'two months' when 30 then 'a month' when 1 then 'one day' else v_days || ' days' end,
          case when v_trial then 'Water your sapling so it grows: choose your plan in “Subscription & payment”. '
               else 'Water your orchard before it goes thirsty: renew in “Subscription & payment”. ' end
            || case when v_free is not null then 'Otherwise the center returns to the free “' || v_free_en || '” plan if its size fits, or becomes read-only'
                    else 'Otherwise the center becomes read-only' end,
          '🌿 ' || case when v_trial then 'Deneme süresi ' else 'Merkez aboneliği ' end
            || case v_days when 60 then 'iki ay' when 30 then 'bir ay' when 1 then 'bir gün' else v_days || ' gün' end || ' içinde bitiyor',
          case when v_trial then 'Fidanınızı büyümesi için sulayın: planınızı “Abonelik ve ödeme” bölümünden seçin. '
               else 'Bahçeniz susuz kalmadan sulayın: “Abonelik ve ödeme” bölümünden yenileyin. ' end
            || case when v_free is not null then 'Aksi halde merkez, boyutu uygunsa ücretsiz “' || v_free_tr || '” planına döner ya da salt okunur olur'
                    else 'Aksi halde merkez salt okunur olur' end,
          '🌿 ' || case when v_trial then 'L’essai se termine' else 'L’abonnement du centre se termine' end || ' dans '
            || case v_days when 60 then 'deux mois' when 30 then 'un mois' when 1 then 'un jour' else v_days || ' jours' end,
          case when v_trial then 'Arrosez votre pousse pour qu’elle grandisse : choisissez votre formule dans « Abonnement et paiement ». '
               else 'Arrosez votre verger avant qu’il n’ait soif : renouvelez dans « Abonnement et paiement ». ' end
            || case when v_free is not null then 'Sinon le centre revient à la formule gratuite « ' || v_free_fr || ' » si sa taille le permet, ou passe en lecture seule'
                    else 'Sinon le centre passe en lecture seule' end)),
        true, 'billing|' || o.id || '|' || (b ->> 'until') || '|' || v_days);
      v_n := v_n + 1;
    -- b) ended, grace running
    elsif b ->> 'state' = 'grace' then
      v_until := to_char((b ->> 'grace_ends')::timestamptz, 'YYYY-MM-DD');
      perform public._notify(o.id, v_staff, 'billing_reminder',
        '🍂 ' || case b ->> 'kind' when 'trial' then 'انتهت ' else 'انتهى ' end || v_what || ' — بستانك ينتظر السقاية',
        'مهلة حتى ' || v_until || ' — جدّد من «الاشتراك والدفع» ليبقى كل شيء كما هو', null,
        jsonb_build_object('_i18n', public._i18n_tb(
          '🍂 ' || case when v_trial then 'The trial has ended' else 'The center’s subscription has ended' end || ' — your orchard is waiting to be watered',
          'Grace period until ' || v_until || ' — renew in “Subscription & payment” to keep everything as it is',
          '🍂 ' || case when v_trial then 'Deneme süresi bitti' else 'Merkez aboneliği bitti' end || ' — bahçeniz sulanmayı bekliyor',
          v_until || ' tarihine kadar ek süre — her şeyin olduğu gibi kalması için “Abonelik ve ödeme” bölümünden yenileyin',
          '🍂 ' || case when v_trial then 'L’essai est terminé' else 'L’abonnement du centre est terminé' end || ' — votre verger attend d’être arrosé',
          'Délai de grâce jusqu’au ' || v_until || ' — renouvelez dans « Abonnement et paiement » pour tout garder tel quel')),
        true, 'billing|' || o.id || '|' || (b ->> 'until') || '|grace');
      v_n := v_n + 1;
    -- c) grace over: fall back to the free plan when the center fits it
    elsif b ->> 'state' = 'expired' and v_free is not null and public._fits_plan(o.id, v_free) then
      update public.organizations set plan_id = v_free, status = 'active', updated_at = now() where id = o.id;
      perform public._notify(o.id, v_staff, 'billing_downgraded', '🌱 عاد المركز إلى خطة «' || coalesce(v_free_name, 'بذرة') || '» المجانية',
        'انتهى ' || v_what || ' — بياناتك محفوظة كلها والمركز يعمل بحدود الخطة المجانية. اسقِ بذرتك من «الاشتراك والدفع» لتكبر من جديد', null,
        jsonb_build_object('_i18n', public._i18n_tb(
          '🌱 The center is back on the free “' || v_free_en || '” plan',
          case when v_trial then 'The trial' else 'The subscription' end || ' has ended — all your data is kept and the center runs within the free plan’s limits. Water your seed in “Subscription & payment” to grow again',
          '🌱 Merkez ücretsiz “' || v_free_tr || '” planına döndü',
          case when v_trial then 'Deneme süresi' else 'Abonelik' end || ' bitti — tüm verileriniz korunuyor ve merkez ücretsiz planın sınırları içinde çalışıyor. Yeniden büyümek için “Abonelik ve ödeme” bölümünden tohumunuzu sulayın',
          '🌱 Le centre est revenu à la formule gratuite « ' || v_free_fr || ' »',
          case when v_trial then 'L’essai' else 'L’abonnement' end || ' est terminé — toutes vos données sont conservées et le centre fonctionne dans les limites de la formule gratuite. Arrosez votre graine dans « Abonnement et paiement » pour grandir à nouveau')),
        true, 'downgrade|' || o.id || '|' || (b ->> 'until'));
      insert into public.audit_log (organization_id, actor_id, action, entity_table, entity_id, diff)
      values (o.id, null, 'update', 'organizations', o.id, jsonb_build_object('billing', 'downgraded_to_free'));
      v_n := v_n + 1;
      u := public._org_usage(o.id); -- the limits just changed
    end if;

    -- d) capacity: <= 5 students left, <= 1 teacher left, full
    v_left := (u ->> 'students_left')::integer;
    if v_left is not null and v_left <= 5 then
      v_max := u ->> 'max_students';
      v_key := 'cap|' || o.id || '|s|' || (u ->> 'plan_id') || '|' || v_max || '|' || case when v_left = 0 then 'full' else 'low' end;
      perform public._notify(o.id, v_staff, 'capacity_warning',
        case when v_left = 0 then '🌳 امتلأ بستانك — وصل المركز للحد الأقصى من الطلاب (' || v_max || ')'
             else '🌿 تبقى ' || public._left_text(v_left, 'طالب', 'طلاب') || ' يمكن إضافتهم ضمن خطة المركز' end,
        case when v_left = 0 then 'وسّع بستانك لطلاب جدد: انتقل لخطة أكبر من «الاشتراك والدفع»'
             else 'بستانك يكبر، ما شاء الله! اسقِه بخطة أكبر من «الاشتراك والدفع» متى احتجت' end,
        null, jsonb_build_object('_i18n', public._i18n_tb(
          case when v_left = 0 then '🌳 Your orchard is full — the center reached its student limit (' || v_max || ')'
               else '🌿 ' || v_left || case when v_left = 1 then ' more student' else ' more students' end || ' can be added on the center’s plan' end,
          case when v_left = 0 then 'Grow your orchard for new students: move to a bigger plan in “Subscription & payment”'
               else 'Your orchard is growing, ma sha Allah! Water it with a bigger plan in “Subscription & payment” whenever you need' end,
          case when v_left = 0 then '🌳 Bahçeniz doldu — merkez öğrenci sınırına ulaştı (' || v_max || ')'
               else '🌿 Merkezin planına ' || v_left || ' öğrenci daha eklenebilir' end,
          case when v_left = 0 then 'Yeni öğrenciler için bahçenizi genişletin: “Abonelik ve ödeme” bölümünden daha büyük bir plana geçin'
               else 'Bahçeniz büyüyor, maşallah! Gerektiğinde “Abonelik ve ödeme” bölümünden daha büyük bir planla sulayın' end,
          case when v_left = 0 then '🌳 Votre verger est plein — le centre a atteint sa limite d’élèves (' || v_max || ')'
               when v_left = 1 then '🌿 Encore 1 élève peut être ajouté dans la formule du centre'
               else '🌿 Encore ' || v_left || ' élèves peuvent être ajoutés dans la formule du centre' end,
          case when v_left = 0 then 'Agrandissez votre verger pour de nouveaux élèves : passez à une formule supérieure dans « Abonnement et paiement »'
               else 'Votre verger grandit, ma sha Allah ! Arrosez-le d’une formule supérieure dans « Abonnement et paiement » quand vous le souhaitez' end)),
        true, v_key);
      v_n := v_n + 1;
    end if;
    v_left := (u ->> 'teachers_left')::integer;
    if v_left is not null and v_left <= 1 then
      v_max := u ->> 'max_teachers';
      v_key := 'cap|' || o.id || '|t|' || (u ->> 'plan_id') || '|' || v_max || '|' || case when v_left = 0 then 'full' else 'low' end;
      perform public._notify(o.id, v_admins, 'capacity_warning',
        case when v_left = 0 then '🌳 وصل المركز للحد الأقصى من المعلمين (' || v_max || ')'
             else '🌿 تبقى إضافة معلم واحد فقط ضمن خطة المركز' end,
        'لتزرع حلقات جديدة: انتقل لخطة أكبر من «الاشتراك والدفع»', null,
        jsonb_build_object('_i18n', public._i18n_tb(
          case when v_left = 0 then '🌳 The center reached its teacher limit (' || v_max || ')' else '🌿 Only one more teacher can be added on the center’s plan' end,
          'To plant new circles: move to a bigger plan in “Subscription & payment”',
          case when v_left = 0 then '🌳 Merkez öğretmen sınırına ulaştı (' || v_max || ')' else '🌿 Merkezin planına yalnızca bir öğretmen daha eklenebilir' end,
          'Yeni halkalar kurmak için: “Abonelik ve ödeme” bölümünden daha büyük bir plana geçin',
          case when v_left = 0 then '🌳 Le centre a atteint sa limite d’enseignants (' || v_max || ')' else '🌿 Un seul enseignant peut encore être ajouté dans la formule du centre' end,
          'Pour planter de nouveaux cercles : passez à une formule supérieure dans « Abonnement et paiement »')),
        true, v_key);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. what the assistants say about it (only where the owner never edited it)
-- ---------------------------------------------------------------------
update public.ai_knowledge
   set title = 'خطة تعزيز الصمود لمراكز قطاع غزة',
       body = $k$خطة خاصة لمراكز تحفيظ القرآن في قطاع غزة: شهران مجانًا بكل المزايا، ثم رسوم تشغيلية بسيطة 7 دولارات شهريًا تساعد في تغطية تكاليف الخوادم واستمرار الخدمة. السعة حتى 500 طالب و25 معلمًا.
- كيف يحصل عليها المركز: يسجّل المركز على الموقع، ثم يقدّم المدير طلب الخطة من صفحة «الاشتراك والدفع» في لوحة مركزه، وتراجع إدارة المنصة الطلب وتوافق عليه. لا تُفعَّل تلقائيًا.
- من تعذّر عليه دفع الرسوم بعد الشهرين يراسل الإدارة، وتنظر في إعفائه أو تمديد المدة.
- من وصلته مطوية بستان القرآن الورقية (شهر مجاني) يحصل على هذه الخطة بدلًا منها وبالخطوات نفسها.
- التفاصيل: https://bustan-alquran.com/gaza$k$,
       updated_at = now()
 where title = 'عرض خاص لمراكز قطاع غزة' and updated_by is null;

-- ---------------------------------------------------------------------
-- 9. privileges
-- ---------------------------------------------------------------------
do $$
declare f text;
begin
  -- internal: called by the functions above only
  foreach f in array array['_steadfast_plan_id()', '_steadfast_months()', '_steadfast_granted(uuid)', '_steadfast_allowed(uuid)',
                           '_steadfast_free_until(uuid)', '_steadfast_grant(uuid, integer)', 'send_billing_reminders()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- signed-in people; each checks who is calling
  foreach f in array array['steadfast_overview(uuid)', 'steadfast_apply(uuid, text, text, text, integer, integer, text, text)', 'steadfast_cancel(uuid)',
                           'platform_steadfast_overview()', 'platform_steadfast_pending_count()', 'platform_steadfast_review(uuid, text, text, integer)',
                           'platform_steadfast_extend(uuid, integer)', 'platform_steadfast_settings(boolean, integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- the public page asks through the site's server
  revoke all on function public.steadfast_offer() from public, anon, authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.steadfast_offer() to service_role;
  end if;
end $$;

notify pgrst, 'reload schema';
