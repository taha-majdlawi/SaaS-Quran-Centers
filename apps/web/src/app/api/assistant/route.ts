import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { readModelReply } from '@/lib/ai/chat-core';
import { centerSnapshot, directorSystemPrompt, ownerSnapshot, ownerSystemPrompt, platformFacts, sanitizeHistory } from '@/lib/ai/assistants';
import { AiUnavailable, generateReply } from '@/lib/ai/provider';
import { overLimit, tooManyJson, visitorIp } from '@/lib/rate-limit';

// The private assistants (lib/ai/assistants.ts): { kind: 'center', org: slug } from a
// center's dashboard, { kind: 'owner' } from the admin console. Who may ask is decided
// by the database: center_ai_take refuses anyone but that center's admin, and
// platform_ai_take anyone but the platform owner (with MFA). Both also count the
// day's replies, so the free model allowance is shared fairly.

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function post(request: Request): Promise<Response> {
  // a burst from one address, before the database or the model is asked (lib/rate-limit.ts)
  if (await overLimit('ai', visitorIp(request.headers))) return tooManyJson(request.headers);
  let body: { kind?: unknown; org?: unknown; messages?: unknown };
  try {
    body = await request.json();
  } catch {
    return bad('طلب غير صالح');
  }
  const history = sanitizeHistory(body.messages);
  if (!history) return bad('اكتب سؤالك');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return bad('سجّل الدخول أولًا', 401);

  let system: string;
  if (body.kind === 'center') {
    if (typeof body.org !== 'string' || !/^[a-z0-9-]{1,64}$/.test(body.org)) return bad('طلب غير صالح');
    const { data: org } = await supabase.from('organizations').select('id, name').eq('slug', body.org).maybeSingle();
    if (!org) return bad('المركز غير موجود', 404);
    const { data: allowed, error } = await supabase.rpc('center_ai_take', { p_org: org.id });
    if (error) return bad('المساعد متاح لمدير المركز فقط', 403);
    if (allowed !== true) return bad('انتهت أسئلة المساعد لهذا اليوم، ويعود غدًا بإذن الله.', 429);
    const [snapshot, facts] = await Promise.all([centerSnapshot(supabase, org.id as string), platformFacts(supabase, 'center')]);
    system = directorSystemPrompt(org.name as string, snapshot, facts);
  } else if (body.kind === 'owner') {
    const { data: allowed, error } = await supabase.rpc('platform_ai_take');
    if (error) return bad('غير مصرّح', 403);
    if (allowed !== true) return bad('انتهت أسئلة المساعد لهذا اليوم، ويعود غدًا.', 429);
    const [snapshot, facts] = await Promise.all([ownerSnapshot(supabase), platformFacts(supabase, 'owner')]);
    system = ownerSystemPrompt(snapshot, facts);
  } else {
    return bad('طلب غير صالح');
  }

  try {
    const raw = await generateReply({ system, history, maxTokens: 900 });
    const text = readModelReply(raw).text;
    if (!text) return bad('لم يصل رد، جرّب مرة أخرى.', 502);
    return NextResponse.json({ reply: text });
  } catch (e) {
    if (!(e instanceof AiUnavailable)) console.error('assistant: model failed', e);
    return bad('المساعد غير متاح الآن، جرّب بعد قليل.', 503);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    return await post(request);
  } catch (e) {
    console.error('assistant failed', e);
    return bad('تعذّر الرد الآن، حاول بعد قليل.', 500);
  }
}
