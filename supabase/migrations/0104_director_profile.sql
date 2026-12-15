-- =============================================================================
-- 0104 - a new center's director arrives with a name and a phone.
--
-- The signup form now asks for the director's full name and mobile (WhatsApp)
-- number and sends them with the account (user_metadata full_name / phone), so
-- the profile has them from the first moment - also when the account waits for
-- its email confirmation. A number that does not look like one is left out
-- rather than refusing the whole account (the form checks it first).
--
-- set_my_profile lets anyone signed in fill in or correct their own name, phone
-- and WhatsApp from «حسابي» (directors who signed up before this, too).
-- =============================================================================

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_phone text;
begin
  begin
    v_phone := public._clean_phone(left(new.raw_user_meta_data ->> 'phone', 40));
  exception when others then
    v_phone := null;
  end;
  insert into public.profiles (id, full_name, phone, whatsapp)
  values (new.id, nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), ''), v_phone, v_phone)
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.set_my_profile(p_full_name text, p_phone text, p_whatsapp text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
begin
  if auth.uid() is null then raise exception 'سجّل الدخول أولًا'; end if;
  if v_name is null or char_length(v_name) < 2 then raise exception 'اكتب اسمك الكامل'; end if;
  if char_length(v_name) > 120 then raise exception 'الاسم أطول من 120 حرفًا'; end if;
  insert into public.profiles (id, full_name, phone, whatsapp)
  values (auth.uid(), v_name, public._clean_phone(p_phone), public._clean_phone(p_whatsapp))
  on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone, whatsapp = excluded.whatsapp;
end;
$$;

revoke all on function public.set_my_profile(text, text, text) from public, anon;
grant execute on function public.set_my_profile(text, text, text) to authenticated;
