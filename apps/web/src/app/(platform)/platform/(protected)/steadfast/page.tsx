import { createClient } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { ConfirmSubmitButton } from '@/components/confirm-submit-button';
import { btn, btnGhost, field } from '@/components/platform-flash';
import { REQUEST_STYLES, STATE_LABELS, fmtDay } from '@/lib/billing/format';
import { staffAr } from '@/lib/i18n/dictionaries/staff.ar';
import { extendSteadfast, reviewSteadfast, saveSteadfastSettings } from '@/lib/steadfast/actions';
import { feeText, type SteadfastOffer } from '@/lib/steadfast/offer';
import type { SteadfastRow } from '@/lib/steadfast/types';

interface Overview {
  offer: SteadfastOffer | null;
  plan_id: string | null;
  pending: number;
  approved: number;
  rows: SteadfastRow[];
}

const OK: Record<string, string> = {
  approved: 'تمت الموافقة، وبدأت الأشهر المجانية وأُبلغ المركز ✓',
  rejected: 'رُفض الطلب وأُبلغ المركز بالسبب',
  extended: 'مُدّدت الفترة المجانية وأُبلغ المركز ✓',
  saved: 'تم الحفظ',
};
const STATUS: Record<string, string> = { approved: 'مقبول', rejected: 'مرفوض' };
const AREAS: Record<string, string> = staffAr.billing.steadfastAreas;

/** Where the request was sent from - a hint, never a proof (a VPN or a SIM of another network changes it). */
function seenFrom(code: string | null) {
  if (code === 'PS') return 'أُرسل من فلسطين';
  if (!code) return 'بلد الإرسال غير معروف';
  let name = code;
  try {
    name = new Intl.DisplayNames(['ar'], { type: 'region' }).of(code) ?? code;
  } catch {
    // an unknown code stays as it is
  }
  return `أُرسل من شبكة في: ${name}`;
}

// «خطة تعزيز الصمود» (0110): the centers of Gaza that applied, and the owner's answer.
export default async function SteadfastPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const supabase = await createClient();
  const { data, error: loadError } = await supabase.rpc('platform_steadfast_overview');
  const o = data as Overview | null;
  if (!o) return <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">{loadError?.message ?? 'تعذّر تحميل الطلبات'}</p>;
  const pending = o.rows.filter((r) => r.status === 'pending');
  const answered = o.rows.filter((r) => r.status !== 'pending');
  const max = { students: o.offer?.max_students ?? null, teachers: o.offer?.max_teachers ?? null };

  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <div>
        <h1 className="mb-1 text-2xl font-bold">خطة تعزيز الصمود</h1>
        <p className="text-sm leading-7 text-gray-500">
          {o.offer
            ? `أشهر مجانية: ${o.offer.free_months}، ثم ${feeText(o.offer)} شهريًا. الحد: ${max.students ?? 'بلا حد'} طالب و${max.teachers ?? 'بلا حد'} معلمًا. السعر والحدود تُعدَّل من `
            : 'الخطة غير فعّالة. فعّلها من '}
          <a href="/plans" className="text-brand underline">
            الخطط والحدود
          </a>
          .
        </p>
      </div>
      {ok && OK[ok] && <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-700">{OK[ok]}</p>}
      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      <section>
        <h2 className="mb-3 text-lg font-semibold">طلبات بانتظار ردك ({pending.length})</h2>
        {pending.length === 0 && <p className="rounded-lg border bg-white p-4 text-sm text-gray-400">لا توجد طلبات جديدة</p>}
        <div className="flex flex-col gap-3">
          {pending.map((r) => {
            const tooBig = (max.students != null && r.students_count > max.students) || (max.teachers != null && r.teachers_count > max.teachers);
            return (
              <div key={r.id} className="rounded-lg border bg-white p-4 text-sm">
                <Head r={r} />
                <Details r={r} />
                <p className={`mt-2 text-xs ${r.seen_country === 'PS' ? 'text-green-700' : 'text-amber-700'}`}>{seenFrom(r.seen_country)}</p>
                {tooBig && <p className="mt-1 text-xs text-red-700">العدد المكتوب أكبر من حدود الخطة.</p>}
                <div className="mt-3 flex flex-wrap items-end gap-3 border-t pt-3">
                  <form action={reviewSteadfast} className="flex items-end gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="approve" />
                    <label className="text-xs text-gray-500">
                      أشهر مجانية
                      <input name="months" type="number" min={1} max={24} required defaultValue={o.offer?.free_months ?? 2} className="mt-1 block w-20 rounded border px-2 py-2 text-sm text-gray-900" />
                    </label>
                    <ConfirmSubmitButton confirmMessage={`الموافقة على طلب ${r.org_name}؟`} className="rounded bg-green-700 px-4 py-2 text-sm font-semibold text-white" pendingText="...">
                      موافقة
                    </ConfirmSubmitButton>
                  </form>
                  <form action={reviewSteadfast} className="flex min-w-[16rem] flex-1 items-end gap-2">
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <input name="note" required maxLength={500} placeholder="سبب الرفض (يظهر للمركز)" className="min-w-0 flex-1 rounded border px-3 py-2 text-sm" />
                    <SubmitButton className="rounded border border-red-300 px-3 py-2 text-sm text-red-700" pendingText="...">
                      رفض
                    </SubmitButton>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {answered.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">الطلبات السابقة (المقبولة: {o.approved})</h2>
          <div className="flex flex-col gap-3">
            {answered.map((r) => (
              <div key={r.id} className="rounded-lg border bg-white p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Head r={r} />
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${REQUEST_STYLES[r.status]}`}>{STATUS[r.status] ?? r.status}</span>
                </div>
                <Details r={r} />
                {r.review_note && <p className="mt-1 text-gray-600">«{r.review_note}»</p>}
                {r.status === 'approved' && (
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t pt-3">
                    <p>
                      {r.free_running ? `مجاني حتى ${fmtDay(r.free_running)}` : `انتهت الأشهر المجانية (${r.free_months})`} · الطلاب {r.usage?.students ?? '—'} · المعلمون {r.usage?.teachers ?? '—'}
                    </p>
                    <form action={extendSteadfast} className="flex items-end gap-2">
                      <input type="hidden" name="id" value={r.id} />
                      <label className="text-xs text-gray-500">
                        أشهر مجانية إضافية
                        <input name="months" type="number" min={1} max={24} required defaultValue={1} className="mt-1 block w-20 rounded border px-2 py-1.5 text-sm text-gray-900" />
                      </label>
                      <ConfirmSubmitButton confirmMessage={`تمديد الفترة المجانية لمركز ${r.org_name}؟`} className={btnGhost} pendingText="...">
                        تمديد
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-semibold">الإعدادات</h2>
        <form action={saveSteadfastSettings} className="flex flex-col gap-4 rounded-lg border bg-white p-4">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="open" defaultChecked={o.offer?.open ?? false} /> استقبال طلبات جديدة
          </label>
          <label className="text-sm">
            الأشهر المجانية للطلبات القادمة
            <input name="months" type="number" min={1} max={24} required defaultValue={o.offer?.free_months ?? 2} className={`${field} block max-w-[8rem]`} />
          </label>
          <p className="text-xs leading-6 text-gray-500">
            إذا غيّرت السعر أو المدة فعدّل أيضًا نص الخطة في{' '}
            <a href="/knowledge" className="text-brand underline">
              معرفة المساعد
            </a>{' '}
            ليجيب المساعد الزوار بالأرقام الجديدة. صفحة الخطة على الموقع تتغير وحدها.
          </p>
          <div>
            <SubmitButton className={btn} pendingText="جاري الحفظ...">
              حفظ
            </SubmitButton>
          </div>
        </form>
      </section>
    </div>
  );
}

function Head({ r }: { r: SteadfastRow }) {
  return (
    <div>
      <a href={`/organizations/${r.organization_id}` as never} className="text-base font-bold hover:underline">
        {r.org_name}
      </a>{' '}
      <span className="text-xs text-gray-400" dir="ltr">
        {r.org_slug}
      </span>
    </div>
  );
}

function Details({ r }: { r: SteadfastRow }) {
  return (
    <>
      <p className="mt-1">
        {AREAS[r.area] ?? r.area} · {r.address} · {r.students_count} طالب · {r.teachers_count} معلم ·{' '}
        <a href={`tel:${r.phone.replace(/[^+0-9]/g, '')}`} dir="ltr" className="inline-block text-brand hover:underline">
          {r.phone}
        </a>
      </p>
      {r.note && <p className="mt-1 text-gray-600">«{r.note}»</p>}
      <p className="mt-1 text-xs text-gray-400">
        {r.requested_by ?? '—'} · {fmtDay(r.created_at)} · المركز مسجّل منذ {fmtDay(r.org_created_at)} · حالته: {STATE_LABELS[r.billing?.state] ?? '—'}
      </p>
    </>
  );
}
