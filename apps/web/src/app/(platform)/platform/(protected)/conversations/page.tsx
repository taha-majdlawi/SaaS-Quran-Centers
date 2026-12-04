import { createClient } from '@/lib/supabase/server';
import { Flash } from '@/components/platform-flash';
import { fmt } from '@/lib/platform/labels';
import { chatModel } from '@/lib/ai/provider';
import { CompareModels } from './compare-models';
import { CHANNEL_LABELS, CHAT_STATUS } from './labels';

// Everything visitors said to the platform's assistant, newest first, the ones
// waiting for a person on top. The website bubble writes here now; WhatsApp next.

interface Row {
  id: string;
  channel: string;
  status: string;
  wa_phone: string | null;
  locale: string | null;
  page: string | null;
  created_at: string;
  last_message_at: string;
  message_count: number;
  last_body: string | null;
  last_role: string | null;
}

const TABS: [string, string][] = [
  ['', 'الكل'],
  ['needs_human', 'بانتظارك'],
  ['open', 'مفتوحة'],
  ['closed', 'مغلقة'],
];

export default async function ConversationsPage({ searchParams }: { searchParams: Promise<{ s?: string; ok?: string; error?: string }> }) {
  const { s = '', ok, error } = await searchParams;
  const status = TABS.some(([v]) => v === s) ? s : '';
  const supabase = await createClient();
  const { data, error: loadError } = await supabase.rpc('platform_ai_conversations', { p_status: status || null, p_limit: 200 });
  const rows = (data ?? []) as Row[];

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="mb-1 text-2xl font-bold">المحادثات</h1>
        <p className="text-sm text-gray-500">ما يسأله الزوار لمساعد بستان القرآن. المحادثات التي طلب فيها الزائر إنسانًا، أو لم يعرف المساعد جوابها، تظهر أولًا.</p>
      </div>
      <Flash ok={ok} error={error ?? loadError?.message} />

      <nav className="flex flex-wrap gap-2 text-sm">
        {TABS.map(([v, label]) => (
          <a
            key={v}
            href={(v ? `/conversations?s=${v}` : '/conversations') as never}
            className={`rounded-full border px-3 py-1 ${status === v ? 'border-brand bg-brand/10 font-semibold text-brand' : 'bg-white hover:bg-gray-50'}`}
          >
            {label}
          </a>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="rounded-lg border bg-white p-6 text-center text-sm text-gray-500">لا محادثات هنا بعد.</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-white">
          {rows.map((r) => {
            const st = CHAT_STATUS[r.status] ?? CHAT_STATUS.open;
            return (
              <li key={r.id}>
                <a href={`/conversations/${r.id}` as never} className="flex items-start gap-3 p-3 hover:bg-gray-50">
                  <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm" dir="auto">
                      <span className="text-gray-400">{r.last_role === 'user' ? 'الزائر: ' : r.last_role === 'agent' ? 'أنت: ' : 'المساعد: '}</span>
                      {r.last_body ?? '—'}
                    </p>
                    <p className="mt-0.5 text-xs text-gray-400">
                      {CHANNEL_LABELS[r.channel] ?? r.channel}
                      {r.wa_phone && <span dir="ltr"> · +{r.wa_phone}</span>} · {r.message_count} رسالة · {fmt(r.last_message_at)}
                    </p>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      )}

      <CompareModels current={chatModel()} />
    </div>
  );
}
