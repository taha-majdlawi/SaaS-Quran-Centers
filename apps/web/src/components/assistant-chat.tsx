'use client';

import { useEffect, useRef, useState } from 'react';
import { Copy, Check, RotateCcw, Send, Sparkles } from 'lucide-react';
import { linkParts } from '@/lib/ai/chat-core';

// The private assistant's chat (the director's in a center, the owner's in the admin
// console). The talk is kept in this tab only (sessionStorage) and the last turns go
// with each question; the server reads the live data itself (app/api/assistant).

interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantStrings {
  hello: string;
  placeholder: string;
  send: string;
  clear: string;
  copy: string;
  copied: string;
  thinking: string;
  failed: string;
  note: string;
  suggestions: string[];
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

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        });
      }}
      className="mt-1 inline-flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-700"
    >
      {ok ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
      {ok ? done : label}
    </button>
  );
}

export function AssistantChat({ kind, org, strings: t }: { kind: 'center' | 'owner'; org?: string; strings: AssistantStrings }) {
  const store = `bustan-assistant:${kind}:${org ?? ''}`;
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(store) ?? '[]');
      if (Array.isArray(saved)) setTurns(saved.filter((x) => x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string'));
    } catch {
      // nothing kept
    }
  }, [store]);

  useEffect(() => {
    try {
      sessionStorage.setItem(store, JSON.stringify(turns.slice(-40)));
    } catch {
      // private window
    }
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns, busy, store]);

  async function ask(raw: string) {
    const question = raw.trim();
    if (!question || busy) return;
    const next = [...turns, { role: 'user' as const, content: question }];
    setTurns(next);
    setDraft('');
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, org, messages: next.slice(-20) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.reply !== 'string') {
        setTurns(turns);
        setDraft(question);
        setError(typeof data.error === 'string' ? data.error : t.failed);
        return;
      }
      setTurns([...next, { role: 'assistant', content: data.reply }]);
    } catch {
      setTurns(turns);
      setDraft(question);
      setError(t.failed);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="flex h-[calc(100dvh-12rem)] min-h-[28rem] flex-col overflow-hidden rounded-2xl border bg-[#FBFAF6] shadow-sm">
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4 text-sm" aria-live="polite">
        <div className="flex gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand/10 text-brand">
            <Sparkles size={16} aria-hidden />
          </span>
          <div className="max-w-[85%] rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-gray-800 shadow-sm">{t.hello}</div>
        </div>
        {turns.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <div dir="auto" className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-se-sm bg-brand px-3 py-2 text-white">
                {m.content}
              </div>
            </div>
          ) : (
            <div key={i} className="flex justify-start ps-10">
              <div className="max-w-[90%]">
                <div dir="auto" className="whitespace-pre-wrap break-words rounded-2xl rounded-ss-sm bg-white px-3 py-2 leading-relaxed text-gray-800 shadow-sm">
                  <Text body={m.content} />
                </div>
                <CopyButton text={m.content} label={t.copy} done={t.copied} />
              </div>
            </div>
          ),
        )}
        {busy && (
          <div className="flex justify-start ps-10">
            <div className="rounded-2xl rounded-ss-sm bg-white px-3 py-2 text-gray-500 shadow-sm">
              <span className="site-chat-dots" aria-label={t.thinking}>
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>
        )}
        {turns.length === 0 && !busy && (
          <div className="flex flex-wrap gap-2 ps-10">
            {t.suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void ask(s)}
                className="rounded-full border border-brand/30 bg-white px-3 py-1.5 text-xs text-brand hover:bg-brand/5"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <p className="border-t bg-red-50 px-4 py-2 text-xs text-red-700">{error}</p>}
      <form
        className="flex items-end gap-2 border-t bg-white p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(draft);
        }}
      >
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setTurns([]);
              setError(null);
            }}
            title={t.clear}
            aria-label={t.clear}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border text-gray-500 hover:bg-gray-50"
          >
            <RotateCcw size={16} aria-hidden />
          </button>
        )}
        <textarea
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask(draft);
            }
          }}
          rows={1}
          maxLength={2000}
          dir="auto"
          placeholder={t.placeholder}
          aria-label={t.placeholder}
          className="max-h-32 min-h-[2.5rem] flex-1 resize-none rounded-xl border px-3 py-2 text-sm outline-none focus:border-brand"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          aria-label={t.send}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand text-white disabled:opacity-40"
        >
          <Send size={18} aria-hidden className="rtl:-scale-x-100" />
        </button>
      </form>
      <p className="bg-white px-4 pb-2 text-[10px] text-gray-400">{t.note}</p>
    </div>
  );
}
