import { redirect } from 'next/navigation';
import { getOrgContext } from '@/lib/tenant/get-org-context';
import { getI18n } from '@/lib/i18n/server';
import { AssistantChat, type AssistantStrings } from '@/components/assistant-chat';

// The director's assistant: asks about this center's day in plain words and gets an
// answer from its live data (lib/ai/assistants.ts). Admins only - the database
// refuses anyone else (center_ai_take, 0101).

const STRINGS: Record<'ar' | 'en', { title: string; intro: string; chat: AssistantStrings }> = {
  ar: {
    title: 'مساعد المدير',
    intro: 'اسأله عن يوم مركزك: من غاب، من يحتاج متابعة، ما ينتظر اعتمادك، أداء المعلمين، أو اطلب منه صياغة إعلان أو رسالة. يقرأ بيانات مركزك فقط ولا يغيّر شيئًا.',
    chat: {
      hello: 'السلام عليكم 🌱 أنا مساعدك في إدارة المركز. اسألني عن أي شيء في يوم مركزك، أو اطلب مني صياغة رسالة.',
      placeholder: 'اكتب سؤالك...',
      send: 'إرسال',
      clear: 'محادثة جديدة',
      copy: 'نسخ',
      copied: 'نُسخ',
      thinking: 'يفكر...',
      failed: 'تعذّر الإرسال. حاول مرة أخرى.',
      note: 'قد يخطئ المساعد أحيانًا، فتحقق من الأرقام المهمة في صفحاتها. المحادثة تبقى في هذه النافذة فقط.',
      suggestions: ['ماذا أتابع اليوم؟', 'من الطلاب الذين قد ينقطعون؟', 'كيف أداء المعلمين هذا الأسبوع؟', 'اكتب إعلانًا لأولياء الأمور عن اختبار الحفظ الأسبوع القادم'],
    },
  },
  en: {
    title: "Director's assistant",
    intro: "Ask about your center's day: who was absent, who needs follow-up, what waits for your approval, how teachers are doing - or have it draft an announcement. It reads your center's data only and changes nothing.",
    chat: {
      hello: "Peace be upon you 🌱 I am your center's assistant. Ask me anything about today, or have me draft a message.",
      placeholder: 'Type your question...',
      send: 'Send',
      clear: 'New conversation',
      copy: 'Copy',
      copied: 'Copied',
      thinking: 'Thinking...',
      failed: 'Could not send. Please try again.',
      note: 'The assistant can make mistakes; check important numbers on their pages. The conversation stays in this window only.',
      suggestions: ['What should I follow up today?', 'Which students may drop out?', 'How are the teachers doing this week?', 'Draft an announcement to parents about next week’s memorization test'],
    },
  },
};

export default async function AssistantPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const org = await getOrgContext(slug);
  if (org.myRole !== 'admin') redirect('/dashboard' as never);
  const { locale } = await getI18n();
  const s = STRINGS[locale === 'ar' ? 'ar' : 'en'];
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-1 text-2xl font-bold">{s.title}</h1>
      <p className="mb-4 text-sm text-gray-500">{s.intro}</p>
      <AssistantChat kind="center" org={org.slug} strings={s.chat} />
    </div>
  );
}
