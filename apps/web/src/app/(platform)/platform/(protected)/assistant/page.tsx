import { AssistantChat } from '@/components/assistant-chat';

// The owner's assistant: the platform's day in plain words, from the same functions
// the console uses (lib/ai/assistants.ts); refused to anyone but the owner with MFA
// (platform_ai_take, 0101).
export default function OwnerAssistantPage() {
  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl font-bold">مساعد المالك</h1>
      <p className="mb-4 text-sm text-gray-500">
        اسأله عن المنصة اليوم: الدفعات التي تنتظرك، التجارب التي تنتهي، المراكز المتوقفة، الأخطاء، الزوار، أو اطلب منه صياغة رسالة لمركز. يقرأ فقط ولا يغيّر شيئًا.
      </p>
      <AssistantChat
        kind="owner"
        strings={{
          hello: 'السلام عليكم 🌱 أنا مساعدك في متابعة المنصة. اسألني عن أي شيء في المراكز والاشتراكات اليوم.',
          placeholder: 'اكتب سؤالك...',
          send: 'إرسال',
          clear: 'محادثة جديدة',
          copy: 'نسخ',
          copied: 'نُسخ',
          thinking: 'يفكر...',
          failed: 'تعذّر الإرسال. حاول مرة أخرى.',
          note: 'قد يخطئ المساعد أحيانًا، فتحقق من الأرقام المهمة في صفحاتها. المحادثة تبقى في هذه النافذة فقط.',
          suggestions: ['ماذا أتابع اليوم؟', 'أي المراكز تنتهي تجربتها قريبًا؟', 'أي المراكز توقفت عن النشاط؟', 'لخّص لي حال المنصة هذا الأسبوع'],
        }}
      />
    </div>
  );
}
