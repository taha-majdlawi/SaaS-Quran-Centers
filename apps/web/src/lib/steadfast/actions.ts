'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { redirect } from 'next/navigation';
import { runRpc, withParam } from '@/lib/calendar/actions-shared';
import { fmtDay } from '@/lib/billing/format';
import { sendEmail } from '@/lib/email/send';
import { productUrl } from '@/lib/auth/signup';
import { staffAr } from '@/lib/i18n/dictionaries/staff.ar';
import { applicationEmail, approvedEmail } from './email';
import { feeText, visitorCountry, type SteadfastOffer } from './offer';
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
  const id = s(formData, 'id');
  const supabase = await createClient();
  // it refuses a request already answered, so an approval is emailed once
  const { error } = await supabase.rpc('platform_steadfast_review', {
    p_id: id,
    p_decision: approve ? 'approve' : 'reject',
    p_note: s(formData, 'note') || null,
    p_months: approve ? Number(s(formData, 'months')) || null : null,
  });
  if (error) redirect(withParam('/steadfast', 'error', error.message) as never);
  if (approve) await tellCenter(id);
  redirect(withParam('/steadfast', 'ok', approve ? 'approved' : 'rejected') as never);
}

/**
 * An email to every active admin of the approved center, beside the notification the database
 * already sent them. The plan is already on: a failure here changes nothing.
 */
async function tellCenter(applicationId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: a } = await admin.from('steadfast_applications').select('organization_id, free_until').eq('id', applicationId).eq('status', 'approved').maybeSingle();
    if (!a) return;
    const [{ data: org }, { data: members }, { data: offer }] = await Promise.all([
      admin.from('organizations').select('name, slug').eq('id', a.organization_id).maybeSingle(),
      admin.from('organization_members').select('user_id').eq('organization_id', a.organization_id).eq('role', 'admin').eq('status', 'active').limit(10),
      admin.rpc('steadfast_offer'),
    ]);
    const o = offer as SteadfastOffer | null;
    if (!org || !o) return;
    await Promise.all(
      (members ?? []).map(async (m) => {
        const { data } = await admin.auth.admin.getUserById(m.user_id);
        if (!data.user?.email) return;
        await sendEmail(
          approvedEmail({
            to: data.user.email,
            orgName: org.name,
            until: fmtDay(a.free_until),
            fee: feeText(o),
            students: o.max_students,
            teachers: o.max_teachers,
            link: productUrl('/billing', org.slug),
          }),
        );
      }),
    );
  } catch {
    // the center has its notification and sees the plan on its billing page either way
  }
}

export async function extendSteadfast(formData: FormData) {
  await runRpc('platform_steadfast_extend', { p_id: s(formData, 'id'), p_months: Number(s(formData, 'months')) || null }, '/steadfast', 'extended');
}

export async function saveSteadfastSettings(formData: FormData) {
  await runRpc('platform_steadfast_settings', { p_open: formData.get('open') === 'on', p_months: Number(s(formData, 'months')) || null }, '/steadfast', 'saved');
}
