-- =========================================================================
-- 0100_ai_chat.sql
-- Conversations with the platform's assistant. One store for every channel:
-- the website bubble now ('web'); WhatsApp ('whatsapp') and the director's
-- assistant ('assistant') come next and write here too, so the owner sees a
-- visitor's whole story in one inbox.
--
-- Nobody signed in reads or writes these tables directly. The website's chat
-- endpoint writes with the service role after its own checks (the visitor
-- proves the conversation is theirs with the random key their browser keeps);
-- the platform owner reads and answers through the platform_ai_* functions.
-- No organization_id yet: a web visitor belongs to no center (the read-only
-- write lock of 0028 applies once a center is attached, in a later migration).
-- =========================================================================

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('web', 'whatsapp', 'assistant')),
  -- web: a random key the visitor's browser keeps; it alone opens the conversation
  visitor_key text check (visitor_key is null or char_length(visitor_key) between 24 and 80),
  -- whatsapp: the sender's number, digits only
  wa_phone text check (wa_phone is null or wa_phone ~ '^[0-9]{6,16}$'),
  status text not null default 'open' check (status in ('open', 'needs_human', 'closed')),
  -- a one-way hash of the visitor's address, only to slow down abuse
  ip_hash text,
  locale text,
  page text,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create index if not exists ai_conversations_recent on public.ai_conversations (last_message_at desc);
create index if not exists ai_conversations_ip on public.ai_conversations (ip_hash, created_at desc);
create unique index if not exists ai_conversations_wa_phone on public.ai_conversations (wa_phone) where channel = 'whatsapp';

create table if not exists public.ai_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  -- user: the visitor; assistant: the AI; agent: the owner answering by hand; note: the owner's private note
  role text not null check (role in ('user', 'assistant', 'agent', 'note')),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists ai_messages_conversation on public.ai_messages (conversation_id, id);
create index if not exists ai_messages_recent on public.ai_messages (created_at desc) where role = 'assistant';

alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
revoke all on public.ai_conversations from public, anon, authenticated;
revoke all on public.ai_messages from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- the owner's inbox
-- ---------------------------------------------------------------------

create or replace function public.platform_ai_conversations(p_status text default null, p_limit integer default 100)
returns table (
  id uuid, channel text, status text, wa_phone text, locale text, page text,
  created_at timestamptz, last_message_at timestamptz, message_count bigint, last_body text, last_role text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select c.id, c.channel, c.status, c.wa_phone, c.locale, c.page, c.created_at, c.last_message_at,
           (select count(*) from public.ai_messages m where m.conversation_id = c.id and m.role <> 'note'),
           l.body, l.role
      from public.ai_conversations c
      left join lateral (
        select m.body, m.role from public.ai_messages m
         where m.conversation_id = c.id and m.role <> 'note' order by m.id desc limit 1
      ) l on true
     where p_status is null or c.status = p_status
     order by (c.status = 'needs_human') desc, c.last_message_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

create or replace function public.platform_ai_conversation(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.is_platform_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'conversation', to_jsonb(c) - 'visitor_key' - 'ip_hash',
           'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'body', m.body, 'created_at', m.created_at) order by m.id)
                                   from public.ai_messages m where m.conversation_id = c.id), '[]'::jsonb))
    into v
    from public.ai_conversations c where c.id = p_id;
  return v;
end;
$$;

-- the owner answers by hand (role 'agent', the visitor sees it) or keeps a private note
create or replace function public.platform_ai_reply(p_id uuid, p_body text, p_note boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
declare v_body text := btrim(coalesce(p_body, ''));
begin
  if not public.is_platform_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if char_length(v_body) not between 1 and 4000 then
    raise exception 'empty or too long' using errcode = '22023';
  end if;
  if not exists (select 1 from public.ai_conversations where id = p_id) then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  insert into public.ai_messages (conversation_id, role, body)
  values (p_id, case when p_note then 'note' else 'agent' end, v_body);
  if not p_note then
    update public.ai_conversations set last_message_at = now(), status = 'open' where id = p_id;
  end if;
end;
$$;

create or replace function public.platform_ai_set_status(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('open', 'needs_human', 'closed') then
    raise exception 'bad status' using errcode = '22023';
  end if;
  update public.ai_conversations set status = p_status where id = p_id;
end;
$$;

-- the number next to the menu entry: conversations waiting for a person
create or replace function public.platform_ai_waiting_count()
returns integer
language sql stable security definer set search_path = public as $$
  select case when public.is_platform_owner()
              then (select count(*)::integer from public.ai_conversations where status = 'needs_human')
              else 0 end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'platform_ai_conversations(text, integer)', 'platform_ai_conversation(uuid)',
    'platform_ai_reply(uuid, text, boolean)', 'platform_ai_set_status(uuid, text)', 'platform_ai_waiting_count()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
