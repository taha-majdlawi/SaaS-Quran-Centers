import { createClient } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { ConfirmSubmitButton } from '@/components/confirm-submit-button';
import { Flash, btn, field } from '@/components/platform-flash';
import { fmt } from '@/lib/platform/labels';
import { deleteKnowledge, saveKnowledge } from '@/lib/platform/ai-actions';
import { plansText, type KnowledgePlan } from '@/lib/ai/knowledge';

// What the assistants know (0102): the owner reads, adds, edits, switches off and
// deletes sections here. A change reaches the next answer - nothing to publish.
// Prices are not kept here: they come live from the plans (/plans).

interface Section {
  id: string;
  title: string;
  body: string;
  audience: 'everyone' | 'staff' | 'owner';
  position: number;
  is_active: boolean;
  updated_at: string;
}

const AUDIENCE: Record<Section['audience'], { label: string; hint: string; cls: string }> = {
  everyone: { label: 'الجميع', hint: 'زوار الموقع وواتساب، ومساعد المدير، ومساعدك', cls: 'bg-green-100 text-green-800' },
  staff: { label: 'المدراء وأنت', hint: 'مساعد المدير ومساعدك فقط، لا يراه الزوار', cls: 'bg-blue-100 text-blue-800' },
  owner: { label: 'أنت فقط', hint: 'مساعدك وحده', cls: 'bg-purple-100 text-purple-800' },
};

function SectionForm({ k, nextPosition }: { k?: Section; nextPosition: number }) {
  return (
    <form action={saveKnowledge} className="grid gap-3 sm:grid-cols-6">
      {k && <input type="hidden" name="id" value={k.id} />}
      <label className="text-sm sm:col-span-3">
        العنوان
        <input name="title" required minLength={2} maxLength={120} defaultValue={k?.title} placeholder="مثلًا: عرض رمضان" className={field} />
      </label>
      <label className="text-sm sm:col-span-2">
        من يعرفه
        <select name="audience" defaultValue={k?.audience ?? 'everyone'} className={field}>
          {Object.entries(AUDIENCE).map(([v, a]) => (
            <option key={v} value={v}>
              {a.label} - {a.hint}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        الترتيب
        <input type="number" name="position" defaultValue={k?.position ?? nextPosition} className={field} />
      </label>
      <label className="text-sm sm:col-span-6">
        المحتوى
        <textarea
          name="body"
          required
          maxLength={6000}
          rows={k ? Math.min(14, Math.max(4, k.body.split('\n').length + 1)) : 5}
          defaultValue={k?.body}
          placeholder="اكتب المعلومة كما تريد أن يعرفها المساعد. سطر لكل نقطة يبدأ بـ - يكون أوضح."
          className={`${field} leading-relaxed`}
          dir="auto"
        />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="active" defaultChecked={k?.is_active ?? true} /> مفعّل (يعرفه المساعد الآن)
      </label>
      <div className="sm:col-span-3 sm:text-left">
        <SubmitButton className={btn} pendingText="...">
          {k ? 'حفظ التعديل' : 'إضافة القسم'}
        </SubmitButton>
      </div>
    </form>
  );
}

export default async function KnowledgePage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const [{ data, error: loadError }, { data: plans }, { data: visitorText }] = await Promise.all([
    supabase.rpc('platform_ai_knowledge'),
    supabase.rpc('public_plans'),
    supabase.rpc('ai_knowledge_text', { p_scope: 'public' }),
  ]);
  const sections = (data ?? []) as Section[];
  const nextPosition = (sections.reduce((m, k) => Math.max(m, k.position), 0) || 0) + 10;
  const active = sections.filter((k) => k.is_active);

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="mb-1 text-2xl font-bold">معرفة المساعد</h1>
        <p className="text-sm text-gray-500">
          كل ما يعرفه المساعد عن بستان القرآن. أضف قسمًا أو عدّله أو أوقفه أو احذفه، ويصل التغيير لأول رد بعده مباشرة. لكل قسم جمهور: «الجميع» يعرفه مساعد الموقع والزوار، و«المدراء وأنت» يبقى داخل
          لوحات المراكز ولوحتك، و«أنت فقط» لمساعدك وحده.
        </p>
      </div>
      <Flash ok={ok} error={error ?? loadError?.message} />

      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-white px-3 py-1 border">{sections.length} قسم</span>
        <span className="rounded-full bg-white px-3 py-1 border">{active.length} مفعّل</span>
        {(['everyone', 'staff', 'owner'] as const).map((a) => (
          <span key={a} className={`rounded-full px-3 py-1 ${AUDIENCE[a].cls}`}>
            {AUDIENCE[a].label}: {active.filter((k) => k.audience === a).length}
          </span>
        ))}
      </div>

      <div className="space-y-4">
        {sections.map((k) => (
          <details key={k.id} className={`group rounded-lg border bg-white ${k.is_active ? '' : 'opacity-60'}`}>
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
              <span className="text-xs text-gray-400 tabular-nums">{k.position}</span>
              <b className="flex-1">{k.title}</b>
              {!k.is_active && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">موقوف</span>}
              <span className={`rounded-full px-2 py-0.5 text-xs ${AUDIENCE[k.audience].cls}`}>{AUDIENCE[k.audience].label}</span>
              <span className="text-xs text-gray-400 group-open:hidden">تعديل ▾</span>
            </summary>
            <div className="border-t p-4">
              <p className="mb-3 text-xs text-gray-400">آخر تعديل {fmt(k.updated_at)}</p>
              <SectionForm k={k} nextPosition={nextPosition} />
              <form action={deleteKnowledge} className="mt-3 border-t pt-3">
                <input type="hidden" name="id" value={k.id} />
                <ConfirmSubmitButton confirmMessage={`حذف قسم «${k.title}» نهائيًا؟ لن يعرفه المساعد بعدها.`} pendingText="..." className="text-xs text-red-600 hover:underline">
                  حذف القسم
                </ConfirmSubmitButton>
              </form>
            </div>
          </details>
        ))}
      </div>

      <div className="rounded-lg border border-dashed bg-white p-4">
        <h2 className="mb-3 font-bold">قسم جديد</h2>
        <SectionForm nextPosition={nextPosition} />
      </div>

      <div className="rounded-lg border bg-gray-50 p-4">
        <h2 className="font-bold">الخطط والأسعار (تلقائي)</h2>
        <p className="mb-2 text-xs text-gray-500">يضيفها المساعد بنفسه من صفحة «الخطط والحدود»، فلا تكتبها هنا حتى لا تختلف عن الموقع.</p>
        <pre className="whitespace-pre-wrap text-sm leading-relaxed" dir="auto">{plansText((plans ?? []) as KnowledgePlan[])}</pre>
      </div>

      <details className="rounded-lg border bg-white p-4">
        <summary className="cursor-pointer font-bold">ما يقرؤه مساعد الموقع الآن (أقسام «الجميع» المفعّلة)</summary>
        <pre className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-700" dir="auto">
          {(visitorText as string | null) ?? 'لا أقسام مفعّلة للجميع؛ يستخدم المساعد النص الافتراضي المكتوب في الكود.'}
        </pre>
        <p className="mt-2 text-xs text-gray-500">
          لتجربة الأثر: اسأل سؤالًا في «جرّب النماذج» في صفحة <a href="/conversations" className="text-brand underline">المحادثات</a>.
        </p>
      </details>
    </div>
  );
}
