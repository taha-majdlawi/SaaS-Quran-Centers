'use server';

import { redirect } from '@/lib/platform/redirect';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { withParam } from '@/lib/calendar/actions-shared';
import { publicSystemPrompt, type KnowledgePlan } from '@/lib/ai/knowledge';
import { CHAT_MODELS, generateReply } from '@/lib/ai/provider';
import { cleanVisitorText, readModelReply } from '@/lib/ai/chat-core';

// The owner's side of the assistant's conversations (the inbox under /conversations).
// Every RPC re-checks is_platform_owner() in the database (0100).

const s = (f: FormData, k: string) => ((f.get(k) as string) ?? '').trim();

async function run(fn: string, args: Record<string, unknown>, back: string, ok: string): Promise<never> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  if (error) return redirect(withParam(back, 'error', error.message) as never);
  return redirect(withParam(back, 'ok', ok) as never);
}

const back = (id: string) => `/conversations/${id}`;

export async function replyToConversation(formData: FormData) {
  const id = s(formData, 'id');
  await run('platform_ai_reply', { p_id: id, p_body: s(formData, 'body'), p_note: formData.get('note') === '1' }, back(id), 'saved');
}

export async function setConversationStatus(formData: FormData) {
  const id = s(formData, 'id');
  await run('platform_ai_set_status', { p_id: id, p_status: s(formData, 'status') }, back(id), 'saved');
}

export interface CompareState {
  question?: string;
  answers?: { model: string; text: string; ms: number; error?: string }[];
  error?: string;
}

/** The same visitor question on each candidate model, side by side, to choose the one that answers best in Arabic. */
export async function compareModels(_prev: CompareState, formData: FormData): Promise<CompareState> {
  const supabase = await createClient();
  const { data: isOwner } = await supabase.rpc('is_platform_owner');
  if (isOwner !== true) return { error: 'غير مصرّح' };
  const question = cleanVisitorText(formData.get('question'));
  if (!question) return { error: 'اكتب سؤالًا (حتى 1000 حرف)' };

  const admin = createAdminClient();
  const [{ data: plans }, { data: sections }] = await Promise.all([admin.rpc('public_plans'), admin.rpc('ai_knowledge_text', { p_scope: 'public' })]);
  const system = publicSystemPrompt((plans ?? []) as KnowledgePlan[], 'web', sections as string | null);
  const answers = await Promise.all(
    CHAT_MODELS.map(async (model) => {
      const started = Date.now();
      try {
        const raw = await generateReply({ system, history: [{ role: 'user', content: question }], model });
        return { model, text: readModelReply(raw).text || '(رد فارغ)', ms: Date.now() - started };
      } catch (e) {
        return { model, text: '', ms: Date.now() - started, error: (e as Error)?.message?.slice(0, 200) ?? 'خطأ' };
      }
    }),
  );
  return { question, answers };
}

// ---- what the assistants know (/knowledge, 0102) ----------------------------------------

export async function saveKnowledge(formData: FormData) {
  const pos = Number(s(formData, 'position'));
  await run(
    'platform_ai_knowledge_save',
    {
      p_id: s(formData, 'id') || null,
      p_title: s(formData, 'title'),
      p_body: s(formData, 'body'),
      p_audience: s(formData, 'audience') || 'everyone',
      p_position: Number.isFinite(pos) ? Math.round(pos) : 100,
      p_active: formData.get('active') === 'on',
    },
    '/knowledge',
    'saved',
  );
}

export async function deleteKnowledge(formData: FormData) {
  await run('platform_ai_knowledge_delete', { p_id: s(formData, 'id') }, '/knowledge', 'deleted');
}
