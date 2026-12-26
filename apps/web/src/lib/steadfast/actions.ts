'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runRpc } from '@/lib/calendar/actions-shared';
import { sendEmail } from '@/lib/email/send';
import { productUrl } from '@/lib/auth/signup';
import { staffAr } from '@/lib/i18n/dictionaries/staff.ar';
import { applicationEmail } from './email';
import { visitorCountry } from './offer';
import type { ApplyState, ApplyValues } from './types';

const s = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
/** Digits only ("120", also ١٢٠), else null: the database then asks for the number. */
const count = (v: string) => {
  const n = v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
  return /^\d{1,6}$/.test(n) ? Number(n) : null;
};

// ---- center admin (/billing). The RPCs check is_org_admin themselves.

export async function steadfastApply(prev: ApplyState, formData: FormData): Promise<ApplyState> {
  const orgId = s(formData, 'orgId');
  const values: ApplyValues = {
    area: s(formData, 'area'),
    address: s(formData, 'address'),
    phone: s(formData, 'phone'),
    students: s(formData, 'students'),
    teachers: s(formData, 'teachers'),
    note: s(formData, 'note'),
  };
  const supabase = await createClient();
  const { error } = await supabase.rpc('steadfast_apply', {
    p_org: orgId,
    p_area: values.area,
    p_address: values.address,
    p_phone: values.phone,
    p_students: count(values.students),
    p_teachers: count(values.teachers),
    p_note: values.note || null,
    p_country: await visitorCountry(),
  });
  if (error) return { error: error.message, attempt: (prev && 'attempt' in prev ? prev.attempt : 0) + 1, values };
  await tellOwners(orgId, values);
  return { done: true };
}

/** An email to the platform's owners. The request is already saved: a failure here changes nothing. */
async function tellOwners(orgId: string, v: ApplyValues): Promise<void> {
  try {
    const admin = createAdminClient();
    const [{ data: org }, { data: owners }] = await Promise.all([
      admin.from('organizations').select('name').eq('id', orgId).maybeSingle(),
      admin.from('platform_owners').select('user_id'),
    ]);
    const areas: Record<string, string> = staffAr.billing.steadfastAreas;
    for (const o of owners ?? []) {
      const { data } = await admin.auth.admin.getUserById(o.user_id);
      if (!data.user?.email) continue;
      await sendEmail(
        applicationEmail({
          to: data.user.email,
          orgName: org?.name ?? '',
          area: areas[v.area] ?? v.area,
          address: v.address,
          phone: v.phone,
          students: v.students,
          teachers: v.teachers,
          note: v.note,
          link: productUrl('/steadfast', 'admin'),
        }),
      );
    }
  } catch {
    // the console shows the request and its count either way
  }
}

export async function steadfastCancel(formData: FormData) {
  await runRpc('steadfast_cancel', { p_id: s(formData, 'id') }, '/billing', 'steadfastCancelled');
}

// ---- platform owner (admin.{domain}/steadfast). Every RPC re-checks the owner itself.

export async function reviewSteadfast(formData: FormData) {
  const approve = s(formData, 'decision') === 'approve';
  await runRpc(
    'platform_steadfast_review',
    {
      p_id: s(formData, 'id'),
      p_decision: approve ? 'approve' : 'reject',
      p_note: s(formData, 'note') || null,
      p_months: approve ? Number(s(formData, 'months')) || null : null,
    },
    '/steadfast',
    approve ? 'approved' : 'rejected',
  );
}

export async function extendSteadfast(formData: FormData) {
  await runRpc('platform_steadfast_extend', { p_id: s(formData, 'id'), p_months: Number(s(formData, 'months')) || null }, '/steadfast', 'extended');
}

export async function saveSteadfastSettings(formData: FormData) {
  await runRpc('platform_steadfast_settings', { p_open: formData.get('open') === 'on', p_months: Number(s(formData, 'months')) || null }, '/steadfast', 'saved');
}
