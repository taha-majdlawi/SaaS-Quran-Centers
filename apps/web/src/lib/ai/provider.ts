import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { ModelMessage } from './chat-core';

/**
 * The one place that talks to a language model. Today: Cloudflare Workers AI (the
 * site's own AI binding - free up to the daily allocation, no extra key, and
 * Cloudflare does not train on what is sent). Another provider (Claude, for example)
 * can be added here later without touching the chat endpoint or the channels.
 *
 * The model is chosen with AI_CHAT_MODEL; the default handles Arabic well.
 */

export const DEFAULT_CHAT_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
/** The candidates the owner can compare from the inbox (all multilingual, Arabic included). */
export const CHAT_MODELS = [
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/google/gemma-3-12b-it',
  '@cf/qwen/qwen3-30b-a3b-fp8',
] as const;

interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export function chatModel(): string {
  const m = (process.env.AI_CHAT_MODEL ?? '').trim();
  return /^@cf\/[\w.-]+\/[\w.-]+$/.test(m) ? m : DEFAULT_CHAT_MODEL;
}

async function binding(): Promise<AiBinding | null> {
  try {
    const env = (await getCloudflareContext({ async: true })).env as { AI?: AiBinding };
    return env.AI ?? null;
  } catch {
    return null; // local `next dev` without the Cloudflare bindings
  }
}

/** The text of a Workers AI answer: older models send { response }, newer ones the chat-completions shape. */
export function answerText(out: unknown): string {
  if (typeof out === 'string') return out;
  if (!out || typeof out !== 'object') return '';
  const o = out as { response?: unknown; choices?: { message?: { content?: unknown } }[] };
  if (typeof o.response === 'string') return o.response;
  const c = o.choices?.[0]?.message?.content;
  return typeof c === 'string' ? c : '';
}

export class AiUnavailable extends Error {}

export async function generateReply(opts: {
  system: string;
  history: ModelMessage[];
  model?: string;
  maxTokens?: number;
}): Promise<string> {
  const ai = await binding();
  if (!ai) throw new AiUnavailable('no AI binding');
  const out = await ai.run(opts.model ?? chatModel(), {
    messages: [{ role: 'system', content: opts.system }, ...opts.history],
    max_tokens: opts.maxTokens ?? 700,
    temperature: 0.3,
  });
  return answerText(out);
}
