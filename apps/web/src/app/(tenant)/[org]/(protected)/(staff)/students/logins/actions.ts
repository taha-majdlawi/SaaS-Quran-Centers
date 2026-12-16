'use server';

import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AccountError, createMissingStudentLogins, createStudentLogin, type CreatedLogin } from '@/lib/accounts/provision';
import { logAudit } from '@/lib/audit/log';

/** The platform owner in support mode acts as the center's admin (get-org-context does the same). */
async function isOwner(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase.rpc('is_platform_owner');
  return data === true;
}

export type OneLoginState = { loginId: string; password: string } | { error: string } | null;

/** The student's page: an account for one student record that has none. */
export async function createLoginForStudent(_prev: OneLoginState, formData: FormData): Promise<OneLoginState> {
  const orgId = String(formData.get('orgId') ?? '');
  const studentId = String(formData.get('studentId') ?? '');
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'unauthorized' };
  try {
    const r = await createStudentLogin(createAdminClient(), user.id, { orgId, studentId, password: String(formData.get('password') ?? ''), owner: await isOwner(supabase) });
    await logAudit(supabase, { organizationId: orgId, actorId: user.id, action: 'insert', entityTable: 'organization_members', entityId: studentId });
    return r;
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
}

export type BatchResult = { created: CreatedLogin[]; failed: { id: string; name: string; error: string }[]; more: boolean } | { error: string };

/** The logins page calls this again and again (a few students each time) until none are left. */
export async function createLoginsBatch(orgId: string, skip: string[], only?: string[], password?: string): Promise<BatchResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'unauthorized' };
  try {
    const r = await createMissingStudentLogins(createAdminClient(), user.id, { orgId, skip: skip.slice(0, 500), only, password, owner: await isOwner(supabase) });
    if (r.created.length) {
      await logAudit(supabase, { organizationId: orgId, actorId: user.id, action: 'insert', entityTable: 'organization_members', entityId: r.created[0].id });
    }
    return r;
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
}
