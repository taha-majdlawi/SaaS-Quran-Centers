'use client';

import { useActionState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SubmitButton } from '@/components/submit-button';
import { steadfastApply } from '@/lib/steadfast/actions';
import { AREAS, type ApplyValues } from '@/lib/steadfast/types';
import type { BillingLabels } from '@/lib/billing/format';

const input = 'mt-1 w-full rounded border px-3 py-2 text-sm';

/** The request for «خطة تعزيز الصمود» on a center's billing page. After an error it keeps what was typed. */
export function SteadfastForm({ orgId, L, areas, initial }: { orgId: string; L: BillingLabels['steadfast']; areas: BillingLabels['steadfastAreas']; initial: ApplyValues }) {
  const [state, action] = useActionState(steadfastApply, null);
  const router = useRouter();
  const done = !!state && 'done' in state;
  // the page then shows the request as "under review"
  useEffect(() => {
    if (done) router.refresh();
  }, [done, router]);

  if (state && 'done' in state) {
    return (
      <p role="status" className="rounded bg-green-50 px-3 py-2 text-sm text-green-700">
        {L.sent}
      </p>
    );
  }
  const v = state?.values ?? initial;
  return (
    <form key={state?.attempt ?? 0} action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="orgId" value={orgId} />
      <label className="text-sm">
        {L.area}
        <select name="area" required defaultValue={v.area} className={input}>
          <option value="" disabled>
            {L.choose}
          </option>
          {AREAS.map((a) => (
            <option key={a} value={a}>
              {areas[a]}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        {L.phone}
        <input name="phone" type="tel" required dir="ltr" inputMode="tel" autoComplete="tel" placeholder="+970 59 000 0000" maxLength={25} defaultValue={v.phone} className={input} />
      </label>
      <label className="text-sm sm:col-span-2">
        {L.address}
        <input name="address" required minLength={3} maxLength={200} defaultValue={v.address} className={input} />
        <span className="mt-1 block text-xs text-gray-500">{L.addressHint}</span>
      </label>
      <label className="text-sm">
        {L.studentsCount}
        <input name="students" type="number" required min={0} max={100000} defaultValue={v.students} className={input} />
      </label>
      <label className="text-sm">
        {L.teachersCount}
        <input name="teachers" type="number" required min={0} max={10000} defaultValue={v.teachers} className={input} />
      </label>
      <label className="text-sm sm:col-span-2">
        {L.note}
        <textarea name="note" rows={2} maxLength={1000} defaultValue={v.note} className={input} />
      </label>
      {state?.error && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-600 sm:col-span-2">
          {state.error}
        </p>
      )}
      <div className="sm:col-span-2">
        <SubmitButton className="rounded bg-brand px-4 py-2 text-sm font-semibold text-white" pendingText={L.sending}>
          {L.submit}
        </SubmitButton>
      </div>
    </form>
  );
}
