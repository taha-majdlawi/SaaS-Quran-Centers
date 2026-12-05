-- =============================================================================
-- 0102 - what the assistants know, kept by the platform owner.
--
-- The owner edits these sections from the console (/knowledge): add, change,
-- switch off or delete. Each section reaches an audience:
--   everyone - the website/WhatsApp assistant, the directors' and the owner's
--   staff    - the directors' assistant and the owner's (internal how-tos)
--   owner    - the owner's assistant only
-- Plan prices are not stored here: they come live from public_plans(), so the
-- assistants and the landing page always agree.
--
-- Read by ai_knowledge_text(scope); the table itself is closed to everyone.
-- Seeded with what the assistant knew in code until now (lib/ai/knowledge.ts,
-- which stays as the fallback when this is empty or unreachable).
-- =============================================================================

create table if not exists public.ai_knowledge (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(title) between 2 and 120),
  body       text not null check (char_length(body) between 1 and 6000),
  audience   text not null default 'everyone' check (audience in ('everyone', 'staff', 'owner')),
  position   integer not null default 100,
  is_active  boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.ai_knowledge enable row level security;
revoke all on public.ai_knowledge from public, anon, authenticated;

insert into public.ai_knowledge (title, body, audience, position) values
  ($k$عن بستان القرآن$k$, $k$منصة عربية لإدارة مراكز ودور تحفيظ القرآن الكريم. تجمع الحلقات والمعلمين والطلاب وأولياء الأمور في مكان واحد، على الويب وتطبيق الجوال، بلا دفاتر ولا تعقيد تقني. صوت المنصة مستوحى من البستان: المركز يبدأ «بذرة» وينمو «غرسة» ثم «شجرة».$k$, 'everyone', 10),
  ($k$من يستخدمها$k$, $k$- المدير: يرى المركز كله: الحلقات، المعلمين، الطلاب، التقارير، الصلاحيات، والاشتراك.
- المعلم: يحضّر حلقته ويسجّل التسميع في دقائق، من الجوال أو الحاسوب.
- الطالب: يرى وِرده وتقدّمه ونقاطه وشاراته، ويسمّع من المصحف في التطبيق.
- ولي الأمر: يطمئن على ابنه: حضوره وحفظه وملاحظات معلمه، ويرى بيانات أبنائه فقط.$k$, 'everyone', 20),
  ($k$المزايا$k$, $k$- التسميع والسرد: الحفظ والمراجعة بالسورة والآية والتقدير، ومتابعة السرد بالأجزاء.
- الحضور بضغطة: تحضير الحلقة في ثوانٍ، وتقارير الغياب والتأخر لكل طالب، وحضور المعلمين.
- نقاط وشارات ومنافسات بين الحلقات وسوق مكافآت، يضبطها المركز بنفسه.
- أولياء الأمور: تقرير أسبوعي بالحضور والحفظ، وإشعارات وإعلانات أولًا بأول.
- المصحف والتسميع الذاتي: الطالب يسمّع من الجوال، والمعلم يراجع ويقيّم.
- تقارير وأهداف حفظ للحلقات والمعلمين والطلاب، ومن يحتاج متابعة.
- شهادات قابلة للتحقق، وتقويم للفعاليات والمسابقات، وإعلانات ورسائل داخلية.
- رسوم الطلاب ومتابعة دفعاتها.
- صفحة عامة لكل مركز برابط خاص وشعاره وألوانه.
- تطبيق الجوال للمعلم والطالب وولي الأمر يعمل حتى مع ضعف الإنترنت: يسجّل المعلم بلا اتصال ويرفع التطبيق البيانات حين يعود.
- عربي أولًا بمصطلحات الحلقات، مع الإنجليزية والتركية والفرنسية.
- كل مركز معزول: لا يصل مركز لبيانات غيره، ولا تُشارك البيانات لأي غرض تسويقي.
- انتقال سهل: نساعد المراكز في نقل بياناتها من نظام سابق.$k$, 'everyone', 30),
  ($k$الاشتراك والدفع$k$, $k$- كل المزايا متاحة في كل الخطط؛ الفرق فقط في عدد الطلاب والمعلمين.
- الاشتراك السنوي يوفّر نحو 17%.
- الدفع بالتحويل البنكي أو المحفظة الإلكترونية أو نقدًا، ثم يُبلغ المدير عن دفعته من صفحة «الاشتراك والدفع» في لوحة مركزه، ويُفعَّل الاشتراك فور التأكيد.
- كل مركز جديد يبدأ بتجربة مجانية 14 يومًا بكل المزايا.
- بعد انتهاء التجربة أو الاشتراك توجد مهلة 7 أيام. بعدها إن كان حجم المركز يناسب الخطة المجانية يعود إليها، وإلا يصبح للاطّلاع فقط حتى التجديد. البيانات تبقى محفوظة كلها.$k$, 'everyone', 40),
  ($k$عرض خاص لمراكز قطاع غزة$k$, $k$مراكز قطاع غزة التي وصلتها مطوية بستان القرآن الورقية تحصل على شهر كامل مجانًا بكل المزايا. للحصول عليه: يسجّل المركز على الموقع، ثم يرسل صورة المطوية واسم المركز على واتساب +970 59 468 1719، ويفعّل فريق الإدارة الشهر المجاني.$k$, 'everyone', 50),
  ($k$البدء$k$, $k$- التسجيل مجاني خلال دقيقة وبدون بطاقة دفع: https://bustan-alquran.com/signup
- يحصل المركز على رابط خاص به، ويصبح من سجّله مديرًا له، ثم يضيف المعلمين والحلقات والطلاب.
- لا يحتاج خبرة تقنية: كل شيء بالعربية من المتصفح أو الجوال.$k$, 'everyone', 60),
  ($k$التطبيقات$k$, $k$- تطبيق الآيفون على App Store: https://apps.apple.com/app/id6833879505
- تطبيق أندرويد على Google Play: https://play.google.com/store/apps/details?id=com.bustanalquran.bustan_alquran_app$k$, 'everyone', 70),
  ($k$التواصل$k$, $k$- واتساب: +970 59 468 1719 (https://wa.me/970594681719)
- البريد: support@bustan-alquran.com
- الموقع: https://bustan-alquran.com$k$, 'everyone', 80);

-- The knowledge one assistant may see, as text ('## title' + body, in order).
--   public: the visitors' assistant (everyone sections)
--   center: a center admin's assistant (everyone + staff)
--   owner : the owner's (all)
create or replace function public.ai_knowledge_text(p_scope text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_aud text[];
begin
  if p_scope = 'public' then
    v_aud := array['everyone'];
  elsif p_scope = 'center' then
    if not (public.is_platform_owner() or exists (
      select 1 from public.organization_members m where m.user_id = auth.uid() and m.role = 'admin' and m.status = 'active')) then
      raise exception 'غير مصرّح';
    end if;
    v_aud := array['everyone', 'staff'];
  elsif p_scope = 'owner' then
    if not public.is_platform_owner() then raise exception 'غير مصرّح'; end if;
    v_aud := array['everyone', 'staff', 'owner'];
  else
    raise exception 'نطاق غير معروف';
  end if;
  return (select string_agg('## ' || title || E'\n' || body, E'\n\n' order by position, title)
          from public.ai_knowledge where is_active and audience = any (v_aud));
end;
$$;

create or replace function public.platform_ai_knowledge()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then raise exception 'غير مصرّح'; end if;
  return coalesce((select jsonb_agg(to_jsonb(k) - 'updated_by' order by k.position, k.title) from public.ai_knowledge k), '[]'::jsonb);
end;
$$;

create or replace function public.platform_ai_knowledge_save(p_id uuid, p_title text, p_body text, p_audience text, p_position integer, p_active boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_platform_owner() then raise exception 'غير مصرّح'; end if;
  if char_length(coalesce(trim(p_title), '')) < 2 then raise exception 'اكتب عنوانًا للقسم'; end if;
  if char_length(coalesce(trim(p_body), '')) < 1 then raise exception 'اكتب محتوى القسم'; end if;
  if char_length(p_body) > 6000 then raise exception 'المحتوى أطول من 6000 حرف'; end if;
  if p_audience not in ('everyone', 'staff', 'owner') then raise exception 'جمهور غير معروف'; end if;
  if p_id is null then
    insert into public.ai_knowledge (title, body, audience, position, is_active, updated_by)
    values (trim(p_title), trim(p_body), p_audience, coalesce(p_position, 100), coalesce(p_active, true), auth.uid())
    returning id into v_id;
  else
    update public.ai_knowledge set title = trim(p_title), body = trim(p_body), audience = p_audience,
      position = coalesce(p_position, position), is_active = coalesce(p_active, is_active), updated_at = now(), updated_by = auth.uid()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'القسم غير موجود'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.platform_ai_knowledge_delete(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then raise exception 'غير مصرّح'; end if;
  delete from public.ai_knowledge where id = p_id;
  if not found then raise exception 'القسم غير موجود'; end if;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['platform_ai_knowledge()', 'platform_ai_knowledge_save(uuid, text, text, text, integer, boolean)', 'platform_ai_knowledge_delete(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- signed-in assistants call it with their session; the website assistant through the service role
revoke all on function public.ai_knowledge_text(text) from public;
revoke all on function public.ai_knowledge_text(text) from anon;
grant execute on function public.ai_knowledge_text(text) to authenticated, service_role;
