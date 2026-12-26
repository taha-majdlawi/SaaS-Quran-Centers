import { SubmitButton } from '@/components/submit-button';
import { SteadfastForm } from '@/components/steadfast-form';
import { fmt } from '@/lib/i18n/config';
import type { BillingLabels } from '@/lib/billing/format';
import { steadfastCancel } from '@/lib/steadfast/actions';
import { feeText, monthsText } from '@/lib/steadfast/offer';
import type { SteadfastOverview } from '@/lib/steadfast/types';

/**
 * «خطة تعزيز الصمود» on a center's billing page (0110): the free period it has, the request
 * under review, or the way to apply (open at once for a center that signed up from /gaza).
 */
export function SteadfastCard({ orgId, data, L, day, startOpen }: { orgId: string; data: SteadfastOverview; L: BillingLabels; day: (iso: string | null) => string; startOpen: boolean }) {
  const { offer, application: a } = data;
  const S = L.steadfast;
  if (!offer) return null;
  const vars = {
    months: monthsText(offer.free_months, L.steadfastMonths),
    price: feeText(offer),
    students: offer.max_students ?? '∞',
    teachers: offer.max_teachers ?? '∞',
  };

  if (data.free_until) {
    return (
      <section className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm">
        <p className="font-bold text-green-900">{fmt(S.free, { date: day(data.free_until) })}</p>
        <p className="mt-1 leading-6 text-green-900">{fmt(S.freeAfter, vars)}</p>
      </section>
    );
  }
  if (a?.status === 'pending') {
    return (
      <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
        <p className="font-bold">{S.pendingTitle}</p>
        <p className="mt-1 text-gray-600">{fmt(S.pendingInfo, { date: day(a.created_at) })}</p>
        <form action={steadfastCancel} className="mt-2">
          <input type="hidden" name="id" value={a.id} />
          <SubmitButton className="text-xs text-red-600 hover:underline" pendingText="...">
            {S.cancel}
          </SubmitButton>
        </form>
      </section>
    );
  }
  // granted once already: from here on it is a plan like the others (and extended by the owner)
  if (data.granted || !offer.open) return null;

  const rejected = a?.status === 'rejected';
  return (
    <details open={startOpen || rejected} className="group rounded-lg border border-brand/30 bg-white">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-brand">
        {S.ask}: {S.title}
      </summary>
      <div className="flex flex-col gap-4 border-t px-4 py-4">
        <p className="text-sm leading-7 text-gray-700">{fmt(S.about, vars)}</p>
        {rejected && (
          <p className="rounded bg-red-50 px-3 py-2 text-sm leading-6 text-red-700">
            <b>{S.rejected}</b>
            {a.review_note && <>: {a.review_note}</>}
            <span className="block">{S.again}</span>
          </p>
        )}
        <SteadfastForm
          orgId={orgId}
          L={S}
          areas={L.steadfastAreas}
          initial={{
            area: a?.area ?? '',
            address: a?.address ?? '',
            phone: a?.phone ?? data.phone ?? '',
            students: String(a?.students_count ?? (data.usage.students || '')),
            teachers: String(a?.teachers_count ?? (data.usage.teachers || '')),
            note: '',
          }}
        />
      </div>
    </details>
  );
}
