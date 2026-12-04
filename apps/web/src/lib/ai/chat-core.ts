/**
 * The pure parts of the website chat (no network, no database), so they are tested
 * on their own: cleaning what a visitor typed, the history the model sees, and the
 * hand-over marker in its answer.
 */
/** The marker the model adds when a person should take over (stripped before the visitor sees the reply). */
export const HANDOFF_MARK = '[[HUMAN]]';

export const MAX_MESSAGE_CHARS = 1000;
/** How many earlier messages the model sees (it keeps answers grounded and the cost flat). */
export const HISTORY_MESSAGES = 12;
/** When the owner answered by hand this recently, the AI stays quiet and leaves the talk to them. */
export const AGENT_QUIET_MS = 30 * 60 * 1000;

export type StoredRole = 'user' | 'assistant' | 'agent' | 'note';
export interface StoredMessage {
  id: number;
  role: StoredRole;
  body: string;
  created_at: string;
}
export interface ModelMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Trims, drops control characters, folds runs of blank lines; null when nothing is left or it is too long. */
export function cleanVisitorText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text || text.length > MAX_MESSAGE_CHARS) return null;
  return text;
}

/** A random key the visitor's browser keeps: only it opens the conversation again. */
export function isVisitorKey(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{24,80}$/.test(v);
}

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/**
 * The last messages as the model sees them: the owner's hand-written answers count as the
 * assistant's (the visitor saw them from "us"), private notes are left out, and the list
 * starts with the visitor and alternates (consecutive same-role turns are merged).
 */
export function toModelHistory(messages: StoredMessage[], limit = HISTORY_MESSAGES): ModelMessage[] {
  const turns: ModelMessage[] = [];
  for (const m of messages) {
    if (m.role === 'note') continue;
    const role = m.role === 'user' ? 'user' : 'assistant';
    const last = turns[turns.length - 1];
    if (last && last.role === role) last.content += `\n\n${m.body}`;
    else turns.push({ role, content: m.body });
  }
  let tail = turns.slice(-limit);
  while (tail.length > 0 && tail[0].role !== 'user') tail = tail.slice(1);
  return tail;
}

/** The owner answered by hand within the quiet window: the AI does not answer over them. */
export function ownerIsTalking(messages: StoredMessage[], now = Date.now()): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'agent') return now - Date.parse(messages[i].created_at) < AGENT_QUIET_MS;
  }
  return false;
}

/** Removes the hand-over marker (and any reasoning the model printed) and says whether it was there. */
export function readModelReply(raw: string): { text: string; handoff: boolean } {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '');
  const handoff = text.includes(HANDOFF_MARK);
  text = text.split(HANDOFF_MARK).join('').replace(/\n{3,}/g, '\n\n').trim();
  return { text, handoff };
}

/**
 * The visitor plainly asks for a person. Checked in code as well as by the model, so
 * such a request always reaches the owner's inbox even when a small model forgets the marker.
 */
export function wantsPerson(text: string): boolean {
  return /(أكلم|اكلم|أتكلم|اتكلم|أتحدث|اتحدث|أتواصل|اتواصل|تواصل)\s*(مع)?\s*(أحد|احد|شخص|حدا|موظف|انسان|إنسان|الإدارة|الادارة|المسؤول|الدعم|فريق)|موظف|شخص حقيقي|إنسان حقيقي|خدمة العملاء|\b(human|real person|representative|talk to (someone|a person|support|an agent))\b/i.test(text);
}

/** Splits text into plain parts and links, so the bubble can show links without HTML injection. */
export function linkParts(text: string): { text: string; href?: string }[] {
  const parts: { text: string; href?: string }[] = [];
  const re = /https?:\/\/[^\s<>()"'،]+[^\s<>()"'،.,!?؟]/g;
  let at = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) parts.push({ text: text.slice(at, i) });
    parts.push({ text: m[0], href: m[0] });
    at = i + m[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}
