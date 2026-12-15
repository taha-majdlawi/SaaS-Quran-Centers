'use server';

import { redirect } from '@/lib/platform/redirect';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { onlyHere } from '@/lib/accounts/provision';
import { logAudit } from '@/lib/audit/log';
import { ALL_MODULE_KEYS } from '@/lib/permissions/modules';
import { staffStrings } from '@/lib/i18n/server';
import { nationalIdField } from '@/lib/auth/national-id';

/**
 * Full account edit (name, email, password, role, status) - not just the
 * organization_members row members/[id] covers, so this needs the Admin
 * API (service_role) the same way members/new-teacher does: changing
 * someone ELSE's email/password can't go through a plain client call.
 */
export async function updateTeacherAccount(formData: FormData) {
  const memberId = formData.get('memberId') as string;
  const userId = formData.get('userId') as string;
  const orgId = formData.get('orgId') as string;
  const fullName = (formData.get('fullName') as string)?.trim();
  const email = (formData.get('email') as string)?.trim().toLowerCase();
  const password = (formData.get('password') as string)?.trim();
  const role = formData.get('role') as string;
  const status = formData.get('status') as string;
  const permissions = ALL_MODULE_KEYS.filter((key) => formData.get(`perm_${key}`) === 'on');

  const supabase = await createClient();
  const {
    data: { user: caller },
  } = await supabase.auth.getUser();

  const { data: callerMembership } = await supabase
    .from('organization_members')
    .select('role')
    .eq('organization_id', orgId)
    .eq('user_id', caller?.id ?? '')
    .eq('status', 'active')
    .maybeSingle();

  if (callerMembership?.role !== 'admin') {
    return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent((await staffStrings()).common.notAllowed)}` as never);
  }

  const admin = createAdminClient();

  // The service-role client bypasses RLS, so the target must be proven to
  // belong to the caller's own center - otherwise an admin of center A could
  // edit (email/password!) any account of center B by posting its ids.
  const { data: target } = await admin
    .from('organization_members')
    .select('id, user_id')
    .eq('id', memberId)
    .eq('organization_id', orgId)
    .maybeSingle();
  if (!target || target.user_id !== userId) {
    return redirect(`/teachers?error=${encodeURIComponent((await staffStrings()).common.noMember)}` as never);
  }
  if (!['admin', 'teacher', 'student', 'guardian'].includes(role) || !['active', 'suspended'].includes(status)) {
    return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent((await staffStrings()).common.invalid)}` as never);
  }

  const authUpdate: { email?: string; password?: string } = {};
  if (email) authUpdate.email = email;
  if (password) authUpdate.password = password;

  if (Object.keys(authUpdate).length > 0) {
    // never an account that is also elsewhere (another center, the owner) - 0093
    if (!(await onlyHere(admin, orgId, userId))) {
      return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent((await staffStrings()).accounts.sharedAccount)}` as never);
    }
    const { error: authError } = await admin.auth.admin.updateUserById(userId, authUpdate);
    if (authError) {
      return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent(authError.message)}` as never);
    }
  }

  await admin.from('profiles').update({ full_name: fullName }).eq('id', userId);

  // phone + WhatsApp: checked and saved by the database (0082)
  const { error: contactError } = await supabase.rpc('set_member_contact', {
    p_org: orgId,
    p_member: memberId,
    p_phone: ((formData.get('phone') as string) ?? '').trim(),
    p_whatsapp: ((formData.get('whatsapp') as string) ?? '').trim(),
  });
  if (contactError) {
    return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent(contactError.message)}` as never);
  }

  if (formData.has('nationalId')) {
    const nationalId = nationalIdField(formData.get('nationalId'));
    const S = await staffStrings();
    if (nationalId === undefined) return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent(S.students.nationalIdInvalid)}` as never);
    const { error: idError } = await supabase.rpc('set_member_national_id', { p_org: orgId, p_member: memberId, p_national_id: nationalId ?? '' });
    if (idError) {
      const message = idError.code === '23505' ? S.students.nationalIdTaken : idError.message;
      return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent(message)}` as never);
    }
  }

  const { error: memberError } = await admin
    .from('organization_members')
    .update({ role, status, permissions })
    .eq('id', memberId)
    .eq('organization_id', orgId);

  if (memberError) {
    return redirect(`/teachers/${memberId}/edit?error=${encodeURIComponent(memberError.message)}` as never);
  }

  if (caller) {
    await logAudit(supabase, {
      organizationId: orgId,
      actorId: caller.id,
      action: 'update',
      entityTable: 'organization_members',
      entityId: memberId,
    });
  }

  return redirect(`/teachers/${memberId}` as never);
}
