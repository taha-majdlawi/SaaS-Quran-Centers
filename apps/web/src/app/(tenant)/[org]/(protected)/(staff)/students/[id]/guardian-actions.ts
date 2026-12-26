'use server';

import { refresh } from 'next/cache';
import { redirect } from '@/lib/platform/redirect';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AccountError, isPlatformOwner, linkGuardian, provisionGuardian } from '@/lib/accounts/provision';
import { accountCreated, accountFailed, type NewAccountState } from '@/lib/accounts/new-account';
import { staffStrings } from '@/lib/i18n/server';

/** The signed-in user, and whether they are the platform owner in support mode. */
async function caller() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return redirect('/login' as never);
  return { id: user.id, opts: { owner: await isPlatformOwner(supabase) } };
}

/**
 * Creates a guardian login and links it to this student (admin only). The sign-in goes back to
 * the form, which shows it once (NewAccountForm); the page around it now shows the guardian.
 */
export async function createGuardianForStudent(prev: NewAccountState, formData: FormData): Promise<NewAccountState> {
  const orgId = formData.get('orgId') as string;
  const studentId = formData.get('studentId') as string;
  const identifier = (formData.get('identifier') as string)?.trim();
  const password = formData.get('password') as string;

  try {
    const me = await caller();
    await provisionGuardian(createAdminClient(), me.id, {
      orgId,
      studentId,
      fullName: (formData.get('fullName') as string)?.trim(),
      identifier,
      password,
      phone: (formData.get('phone') as string)?.trim(),
    }, me.opts);
  } catch (e) {
    const message = e instanceof AccountError ? e.message : (await staffStrings()).students.createFailed;
    return accountFailed(prev, message);
  }
  refresh();
  return accountCreated(identifier, password);
}

/** Links an existing guardian, or clears the link when guardianMemberId is empty. */
export async function setStudentGuardian(formData: FormData) {
  const orgId = formData.get('orgId') as string;
  const studentId = formData.get('studentId') as string;
  const guardianMemberId = ((formData.get('guardianMemberId') as string) ?? '') || null;
  const back = `/students/${studentId}/edit`;

  try {
    const me = await caller();
    await linkGuardian(createAdminClient(), me.id, { orgId, studentId, guardianMemberId }, me.opts);
  } catch (e) {
    const message = e instanceof AccountError ? e.message : (await staffStrings()).students.linkFailed;
    return redirect(`${back}?error=${encodeURIComponent(message)}` as never);
  }
  return redirect(`${back}?guardianLinked=1` as never);
}
