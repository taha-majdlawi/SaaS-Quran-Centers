'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, Sprout, X } from 'lucide-react';
import { linkParts } from '@/lib/ai/chat-core';

// The website's chat bubble: the platform's assistant answers visitors from what it
// knows about Bustan (lib/ai/knowledge.ts) and hands over to the team when it
// should. The conversation is kept in this browser (its id and a random key) so a
// reload finds it again, and the team's own answers arrive while the panel is open.

interface Line {
  id: number | string;
  role: 'user' | 'assistant' | 'agent';
  body: string;
}

const STORE = 'bustan-site-chat';
/** Set when the visitor closes the panel, so it does not open by itself again this visit. */
const DISMISSED = 'bustan-site-chat-closed';

const STRINGS = {
  ar: {
    open: 'تحدّث مع مساعد بستان القرآن',
    title: 'مساعد بستان القرآن',
    subtitle: 'يجيبك فورًا، ويحوّلك للفريق عند الحاجة',
    hello: 'السلام عليكم 🌱 أنا مساعد بستان القرآن. اسألني عن المنصة، أو الخطط، أو كيف تسجّل مركزك.',
    placeholder: 'اكتب سؤالك...',
    send: 'إرسال',
    close: 'إغلاق',
    team: 'فريق بستان القرآن',
    thinking: 'يكتب...',
    waiting: 'وصلت رسالتك، وسيرد عليك الفريق هنا.',
    handoff: 'سيتابع معك أحد أعضاء الفريق قريبًا.',
    failed: 'تعذّر الإرسال. حاول مرة أخرى.',
    note: 'قد يخطئ المساعد أحيانًا. لا تشارك كلمات المرور أو بيانات الدفع.',
    suggestions: ['ما هي خطط الاشتراك؟', 'كيف أسجّل مركزي؟', 'ماذا يرى ولي الأمر؟', 'عرض مراكز قطاع غزة'],
  },
  en: {
    open: 'Chat with the Bustan assistant',
    title: 'Bustan assistant',
    subtitle: 'Answers right away, and brings in the team when needed',
    hello: 'Peace be upon you 🌱 I am the Bustan al-Quran assistant. Ask me about the platform, the plans, or how to register your center.',
    placeholder: 'Type your question...',
    send: 'Send',
    close: 'Close',
    team: 'Bustan team',
    thinking: 'Typing...',
    waiting: 'Your message arrived; the team will answer here.',
    handoff: 'A member of the team will follow up with you soon.',
    failed: 'Could not send. Please try again.',
    note: 'The assistant can make mistakes. Never share passwords or payment details.',
    suggestions: ['What are the plans?', 'How do I register my center?', 'What do parents see?', 'Is there an app?'],
  },
} as const;

function readStore(): { id: string; key: string } | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    return v && typeof v.id === 'string' && typeof v.key === 'string' ? v : null;
  } catch {
    return null;
  }
}
function writeStore(v: { id: string; key: string }) {
  try {
    localStorage.setItem(STORE, JSON.stringify(v));
  } catch {
    // private window: the chat still works, it just is not kept
  }
}

function Text({ body }: { body: string }) {
  return (
    <>
      {linkParts(body).map((p, i) =>
        p.href ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
            {p.text}
          </a>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

export function SiteChat({ locale, autoOpen = false }: { locale: string; autoOpen?: boolean }) {
  const t = locale === 'ar' ? STRINGS.ar : STRINGS.en;
  const [open, setOpenState] = useState(false);
  const opened = useRef<'auto' | 'hand'>('hand');
  const setOpen = useCallback((next: boolean | ((v: boolean) => boolean)) => {
    setOpenState((prev) => {
      const v = typeof next === 'function' ? next(prev) : next;
      if (prev && !v) {
        try {
          sessionStorage.setItem(DISMISSED, '1');
        } catch {
          // private window: it may open again on the next visit, nothing more
        }
      }
      return v;
    });
  }, []);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const conv = useRef<{ id: string; key: string } | null>(null);
  const lastId = useRef(0);
  /** A message is on its way: the timer must not fetch it too, or it shows twice. */
  const sending = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const merge = useCallback((incoming: Line[]) => {
    if (!incoming.length) return;
    setLines((prev) => {
      const seen = new Set(prev.map((l) => String(l.id)));
      const fresh = incoming.filter((l) => !seen.has(String(l.id)));
      return fresh.length ? [...prev, ...fresh] : prev;
    });
    for (const l of incoming) if (typeof l.id === 'number' && l.id > lastId.current) lastId.current = l.id;
  }, []);

  const pull = useCallback(async () => {
    const c = conv.current;
    if (!c || sending.current) return;
    try {
      const res = await fetch(`/api/chat?c=${encodeURIComponent(c.id)}&k=${encodeURIComponent(c.key)}&after=${lastId.current}`, { cache: 'no-store' });
      if (res.status === 404) {
        conv.current = null;
        return;
      }
      if (res.ok) merge(((await res.json()).messages ?? []) as Line[]);
    } catch {
      // offline for a moment: the next pull catches up
    }
  }, [merge]);

  // the conversation from an earlier visit
  useEffect(() => {
    conv.current = readStore();
  }, []);

  // the home page greets the visitor with the panel already open, once they have had
  // a moment to see the page; not again after they close it in this visit. Computers
  // only: on a phone the panel would cover most of the screen.
  useEffect(() => {
    if (!autoOpen || !window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches) return;
    let closed = false;
    try {
      closed = sessionStorage.getItem(DISMISSED) === '1';
    } catch {
      // no storage: open anyway
    }
    if (closed) return;
    const timer = setTimeout(() => {
      opened.current = 'auto';
      setOpenState(true);
    }, 1200);
    return () => clearTimeout(timer);
  }, [autoOpen]);

  // while open: load once, then pick up the team's answers
  useEffect(() => {
    if (!open) return;
    void pull();
    const timer = setInterval(() => void pull(), 20_000);
    if (opened.current === 'hand') inputRef.current?.focus();
    opened.current = 'hand';
    return () => clearInterval(timer);
  }, [open, pull]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [lines, busy, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || busy) return;
    setDraft('');
    setStatus(null);
    const tempId = `tmp-${Date.now()}`;
    setLines((prev) => [...prev, { id: tempId, role: 'user', body: message }]);
    setBusy(true);
    sending.current = true;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conversationId: conv.current?.id, visitorKey: conv.current?.key, message, locale, page: location.pathname }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLines((prev) => prev.filter((l) => l.id !== tempId));
        setDraft(message);
        setStatus(typeof data.error === 'string' ? data.error : t.failed);
        return;
      }
      conv.current = { id: data.conversationId, key: data.visitorKey };
      writeStore(conv.current);
      // the stored copy may already be on screen (a fetch that started before this send): keep one
      setLines((prev) =>
        prev.some((l) => l.id === data.userMessageId)
          ? prev.filter((l) => l.id !== tempId)
          : prev.map((l) => (l.id === tempId ? { ...l, id: data.userMessageId ?? tempId } : l)),
      );
      if (typeof data.userMessageId === 'number') lastId.current = Math.max(lastId.current, data.userMessageId);
      if (data.reply) merge([data.reply as Line]);
      if (data.waiting) setStatus(t.waiting);
      else if (data.handoff) setStatus(t.handoff);
    } catch {
      setLines((prev) => prev.filter((l) => l.id !== tempId));
      setDraft(message);
      setStatus(t.failed);
    } finally {
      sending.current = false;
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    // bottom right in every language: the growing tree (components/growing-tree.tsx) stands bottom left
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end print:hidden" dir="ltr">
      {open && (
        <section
          role="dialog"
          aria-label={t.title}
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="site-chat-panel mb-3 flex h-[min(34rem,calc(100dvh-6rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-black/10 bg-[#FBFAF6] shadow-2xl"
        >
          <header className="flex items-center gap-3 bg-gradient-to-l from-[#0F3F2D] to-[#1E7A54] px-4 py-3 text-white">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15">
              <Sprout size={20} aria-hidden />
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="font-bold">{t.title}</p>
              <p className="truncate text-xs text-white/75">{t.subtitle}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t.close} className="rounded-full p-1.5 hover:bg-white/15">
              <X size={18} aria-hidden />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto px-3 py-3 text-sm" aria-live="polite">
            <div className="max-w-[85%] rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-gray-800 shadow-sm">{t.hello}</div>
            {lines.map((l) => (
              <div key={l.id} className={l.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                <div
                  dir="auto"
                  className={
                    l.role === 'user'
                      ? 'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-se-sm bg-[#1E7A54] px-3 py-2 text-white'
                      : 'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-gray-800 shadow-sm'
                  }
                >
                  {l.role === 'agent' && <p className="mb-0.5 text-[11px] font-semibold text-[#A87A22]">{t.team}</p>}
                  <Text body={l.body} />
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-gray-500 shadow-sm">
                  <span className="site-chat-dots" aria-label={t.thinking}>
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
            )}
            {lines.length === 0 && !busy && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {t.suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="rounded-full border border-[#1E7A54]/30 bg-white px-3 py-1 text-xs text-[#1E7A54] hover:bg-[#1E7A54]/5"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          {status && <p className="border-t border-black/5 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">{status}</p>}
          <form
            className="flex items-end gap-2 border-t border-black/10 bg-white p-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send(draft);
                }
              }}
              rows={1}
              maxLength={1000}
              dir="auto"
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              className="max-h-28 min-h-[2.5rem] flex-1 resize-none rounded-xl border border-black/10 px-3 py-2 text-sm outline-none focus:border-[#1E7A54]"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label={t.send}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#1E7A54] text-white disabled:opacity-40"
            >
              <Send size={18} aria-hidden className="rtl:-scale-x-100" />
            </button>
          </form>
          <p className="bg-white px-3 pb-2 text-[10px] leading-snug text-gray-400">{t.note}</p>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? t.close : t.open}
        className="site-chat-fab grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[#D9AE4B] to-[#A87A22] text-white shadow-lg ring-4 ring-white/80 transition hover:scale-105"
      >
        {open ? <X size={24} aria-hidden /> : <MessageCircle size={26} aria-hidden />}
      </button>
    </div>
  );
}
