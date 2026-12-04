'use client';

import { useActionState } from 'react';
import { compareModels, type CompareState } from '@/lib/platform/ai-actions';
import { btn, field } from '@/components/platform-flash';

// Ask the same question on each free model and read the answers side by side.
export function CompareModels({ current }: { current: string }) {
  const [state, action, pending] = useActionState<CompareState, FormData>(compareModels, {});
  return (
    <div className="rounded-lg border bg-white p-4">
      <h2 className="font-bold">جرّب النماذج</h2>
      <p className="mb-3 text-sm text-gray-500">
        اكتب سؤالًا كما يكتبه زائر، وقارن ردود النماذج المجانية. النموذج المستخدم الآن: <span dir="ltr" className="font-mono text-xs">{current}</span>
        {' '}(يُغيَّر بالمتغير <span dir="ltr" className="font-mono text-xs">AI_CHAT_MODEL</span>).
      </p>
      <form action={action} className="flex flex-col gap-2 sm:flex-row">
        <input name="question" required maxLength={1000} defaultValue={state.question ?? ''} placeholder="مثلًا: كم سعر الاشتراك لمركز فيه 80 طالبًا؟" className={`${field} mt-0 flex-1`} />
        <button type="submit" disabled={pending} className={btn}>
          {pending ? 'جاري السؤال...' : 'قارن'}
        </button>
      </form>
      {state.error && <p className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-600">{state.error}</p>}
      {state.answers && (
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {state.answers.map((a) => (
            <div key={a.model} className={`rounded-lg border p-3 ${a.model === current ? 'border-brand' : ''}`}>
              <p dir="ltr" className="mb-2 flex justify-between font-mono text-[11px] text-gray-500">
                <span>{a.model.replace('@cf/', '')}</span>
                <span>{(a.ms / 1000).toFixed(1)}s</span>
              </p>
              {a.error ? (
                <p className="text-sm text-red-600" dir="ltr">{a.error}</p>
              ) : (
                <p className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{a.text}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
