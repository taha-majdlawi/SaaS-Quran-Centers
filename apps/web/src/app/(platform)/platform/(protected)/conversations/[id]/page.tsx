import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { Flash, btn, btnGhost, field } from '@/components/platform-flash';
import { fmt } from '@/lib/platform/labels';
import { replyToConversation, setConversationStatus } from '@/lib/platform/ai-actions';
import { CHANNEL_LABELS, CHAT_STATUS } from '../labels';

// One conversation: what the visitor and the assistant said, the owner's answer by
// hand (the visitor sees it in the bubble; the assistant then stays quiet for 30
// minutes), private notes, and the status.

interface Detail {
  conversation: { id: string; channel: string; status: string; wa_phone: string | null; locale: string | null; page: string | null; created_at: string };
  messages: { id: number; role: 'user' | 'assistant' | 'agent' | 'note'; body: string; created_at: string }[];
}

const WHO: Record<string, { label: string; cls: string }> = {
  user: { label: 'الزائر', cls: 'bg-white border' },
  assistant: { label: 'المساعد', cls: 'bg-green-50' },
  agent: { label: 'أنت', cls: 'bg-amber-50' },
  note: { label: 'ملاحظة خاصة', cls: 'bg-gray-100 border border-dashed text-gray-600' },
};

export default async function ConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { id } = await params;
  const { ok, error } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.rpc('platform_ai_conversation', { p_id: id });
  const detail = data as Detail | null;
  if (!detail?.conversation) notFound();
  const c = detail.conversation;
  const st = CHAT_STATUS[c.status] ?? CHAT_STATUS.open;
  const canReply = c.channel === 'web';

  return (
    <div className="max-w-3xl space-y-5">
      <a href="/conversations" className="text-sm text-brand hover:underline">→ كل المحادثات</a>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">محادثة من {CHANNEL_LABELS[c.channel] ?? c.channel}</h1>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
      </div>
      <p className="text-sm text-gray-500">
        بدأت {fmt(c.created_at)}
        {c.locale && <> · اللغة {c.locale}</>}
        {c.page && <> · من الصفحة <span dir="ltr">{c.page}</span></>}
        {c.wa_phone && <> · <span dir="ltr">+{c.wa_phone}</span></>}
      </p>
      <Flash ok={ok} error={error} />

      <ol className="space-y-2">
        {detail.messages.map((m) => {
          const who = WHO[m.role] ?? WHO.user;
          return (
            <li key={m.id} className={`rounded-lg p-3 text-sm ${who.cls}`}>
              <p className="mb-1 text-xs text-gray-400">
                {who.label} · {fmt(m.created_at)}
              </p>
              <p className="whitespace-pre-wrap break-words" dir="auto">{m.body}</p>
            </li>
          );
        })}
      </ol>

      {canReply ? (
        <form action={replyToConversation} className="space-y-2 rounded-lg border bg-white p-4">
          <input type="hidden" name="id" value={c.id} />
          <label className="block text-sm font-semibold">
            ردّك
            <textarea name="body" required maxLength={4000} rows={3} className={field} dir="auto" />
          </label>
          <p className="text-xs text-gray-500">يظهر للزائر في فقاعة المحادثة باسم «فريق بستان القرآن» إن كانت مفتوحة عنده، ويتوقف المساعد عن الرد 30 دقيقة ليترك الحديث لك. لا يصله إشعار إن أغلق الموقع.</p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton className={btn} pendingText="...">أرسل للزائر</SubmitButton>
            <button type="submit" name="note" value="1" className={btnGhost}>احفظ كملاحظة خاصة</button>
          </div>
        </form>
      ) : (
        <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-500">الرد من هنا متاح لمحادثات الموقع فقط الآن.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {Object.entries(CHAT_STATUS)
          .filter(([v]) => v !== c.status)
          .map(([v, s]) => (
            <form key={v} action={setConversationStatus}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="status" value={v} />
              <SubmitButton className={btnGhost} pendingText="...">اجعلها «{s.label}»</SubmitButton>
            </form>
          ))}
      </div>
    </div>
  );
}
