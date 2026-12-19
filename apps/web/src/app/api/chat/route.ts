import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cleanVisitorText, isUuid, isVisitorKey, ownerIsTalking, readModelReply, toModelHistory, wantsPerson, type StoredMessage } from '@/lib/ai/chat-core';
import { CONTACT, publicSystemPrompt, type KnowledgePlan } from '@/lib/ai/knowledge';
import { AiUnavailable, CHAT_MODELS, generateReply } from '@/lib/ai/provider';
import { overLimit, tooManyJson, visitorIp } from '@/lib/rate-limit';

// The website's chat bubble (components/site-chat.tsx). Anyone may ask, so every
// guard lives here: the visitor proves a conversation is theirs with the random key
// their browser keeps, the number of conversations and messages is capped per
// address, and the model's daily use is capped for the whole site. The tables are
// closed to everyone but the service role and the owner's functions (0100).

const LIMITS = {
  conversationsPerAddressPerDay: 15,
  messagesPerConversationPer10Min: 15,
  repliesPerDay: Number(process.env.AI_DAILY_REPLIES) > 0 ? Number(process.env.AI_DAILY_REPLIES) : 400,
};

const FALLBACK = `عذرًا، لا أستطيع الرد الآن. تواصل معنا على واتساب ${CONTACT.whatsapp} أو على ${CONTACT.email} وسنساعدك بإذن الله.`;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function addressHash(request: Request): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const data = new TextEncoder().encode(`bustan-chat:${process.env.AI_IP_SALT ?? ''}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

function newVisitorKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Buffer.from(bytes).toString('base64url');
}

const sinceMinutes = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

async function post(request: Request) {
  // a burst from one address, before any database call or model reply (lib/rate-limit.ts)
  if (await overLimit('ai', visitorIp(request.headers))) return tooManyJson(request.headers);
  let body: { conversationId?: unknown; visitorKey?: unknown; message?: unknown; locale?: unknown; page?: unknown; model?: unknown };
  try {
    body = await request.json();
  } catch {
    return bad('طلب غير صالح');
  }
  const text = cleanVisitorText(body.message);
  if (!text) return bad('الرسالة فارغة أو طويلة جدًا');

  const admin = createAdminClient();
  const ipHash = await addressHash(request);

  // the visitor's own conversation, or a new one
  let conversationId: string | null = null;
  let visitorKey = isVisitorKey(body.visitorKey) ? body.visitorKey : null;
  if (isUuid(body.conversationId) && visitorKey) {
    const { data } = await admin
      .from('ai_conversations')
      .select('id')
      .eq('id', body.conversationId)
      .eq('visitor_key', visitorKey)
      .eq('channel', 'web')
      .maybeSingle();
    conversationId = data?.id ?? null;
  }
  if (!conversationId) {
    const { count } = await admin
      .from('ai_conversations')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', sinceMinutes(24 * 60));
    if ((count ?? 0) >= LIMITS.conversationsPerAddressPerDay) return bad('محادثات كثيرة اليوم، حاول لاحقًا أو راسلنا على واتساب.', 429);
    visitorKey = newVisitorKey();
    const { data, error } = await admin
      .from('ai_conversations')
      .insert({
        channel: 'web',
        visitor_key: visitorKey,
        ip_hash: ipHash,
        locale: typeof body.locale === 'string' ? body.locale.slice(0, 8) : null,
        page: typeof body.page === 'string' ? body.page.slice(0, 200) : null,
      })
      .select('id')
      .single();
    if (error || !data) return bad('تعذّر بدء المحادثة', 500);
    conversationId = data.id as string;
  } else {
    const { count } = await admin
      .from('ai_messages')
      .select('id', { count: 'exact', head: true })
      .eq('conversation_id', conversationId)
      .eq('role', 'user')
      .gte('created_at', sinceMinutes(10));
    if ((count ?? 0) >= LIMITS.messagesPerConversationPer10Min) return bad('رسائل كثيرة خلال وقت قصير، انتظر قليلًا.', 429);
  }

  const { data: userRow } = await admin
    .from('ai_messages')
    .insert({ conversation_id: conversationId, role: 'user', body: text })
    .select('id')
    .single();
  await admin.from('ai_conversations').update({ last_message_at: new Date().toISOString() }).eq('id', conversationId);

  const { data: rows } = await admin
    .from('ai_messages')
    .select('id, role, body, created_at')
    .eq('conversation_id', conversationId)
    .order('id', { ascending: false })
    .limit(30);
  const history = ((rows ?? []) as StoredMessage[]).reverse();
  const base = { conversationId, visitorKey, userMessageId: userRow?.id ?? null };

  // the owner is answering by hand: no AI reply over them
  if (ownerIsTalking(history)) return NextResponse.json({ ...base, reply: null, waiting: true });

  let reply = FALLBACK;
  let handoff = wantsPerson(text);
  // one of the listed free models may be asked for by name (to compare them on the live
  // site); anything else uses the configured one. The same limits apply either way.
  const model = (CHAT_MODELS as readonly string[]).includes(body.model as string) ? (body.model as string) : undefined;
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const { count: usedToday } = await admin
    .from('ai_messages')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'assistant')
    .gte('created_at', dayStart.toISOString());

  if ((usedToday ?? 0) < LIMITS.repliesPerDay) {
    try {
      const [{ data: plans }, { data: sections }] = await Promise.all([admin.rpc('public_plans'), admin.rpc('ai_knowledge_text', { p_scope: 'public' })]);
      const system = publicSystemPrompt((plans ?? []) as KnowledgePlan[], 'web', sections as string | null);
      const raw = await generateReply({ system, history: toModelHistory(history), model });
      const read = readModelReply(raw);
      if (read.text) reply = read.text;
      handoff = handoff || read.handoff;
    } catch (e) {
      if (!(e instanceof AiUnavailable)) console.error('site chat: model failed', e);
      handoff = true; // a person should see a visitor the assistant could not answer
    }
  } else {
    handoff = true;
  }

  const { data: replyRow } = await admin
    .from('ai_messages')
    .insert({ conversation_id: conversationId, role: 'assistant', body: reply.slice(0, 4000) })
    .select('id')
    .single();
  await admin
    .from('ai_conversations')
    .update({ last_message_at: new Date().toISOString(), ...(handoff ? { status: 'needs_human' } : {}) })
    .eq('id', conversationId);

  return NextResponse.json({ ...base, reply: { id: replyRow?.id ?? null, role: 'assistant', body: reply }, handoff });
}

// the visitor's conversation again (after a reload), and the owner's hand-written answers as they come
async function get(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('c');
  const key = url.searchParams.get('k');
  const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
  if (!isUuid(id) || !isVisitorKey(key)) return bad('طلب غير صالح');

  const admin = createAdminClient();
  const { data: conv } = await admin
    .from('ai_conversations')
    .select('id, status')
    .eq('id', id)
    .eq('visitor_key', key)
    .eq('channel', 'web')
    .maybeSingle();
  if (!conv) return bad('غير موجودة', 404);

  const { data } = await admin
    .from('ai_messages')
    .select('id, role, body')
    .eq('conversation_id', id)
    .in('role', ['user', 'assistant', 'agent'])
    .gt('id', after)
    .order('id', { ascending: true })
    .limit(60);
  return NextResponse.json({ messages: data ?? [], status: conv.status });
}

// a failure anywhere still answers in JSON, so the bubble can say so
async function guarded(fn: (r: Request) => Promise<Response>, request: Request): Promise<Response> {
  try {
    return await fn(request);
  } catch (e) {
    console.error('site chat failed', e);
    return bad('تعذّر الرد الآن، حاول بعد قليل.', 500);
  }
}

export const POST = (request: Request) => guarded(post, request);
export const GET = (request: Request) => guarded(get, request);
