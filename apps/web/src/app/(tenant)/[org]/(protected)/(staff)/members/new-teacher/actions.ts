'use server';

import { redirect } from '@/lib/platform/redirect';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { AccountError, isPlatformOwner, provisionTeacher } from '@/lib/accounts/provision';
import { accountCreated, accountFailed, type NewAccountState } from '@/lib/accounts/new-account';
import { staffStrings } from '@/lib/i18n/server';
import { nationalIdField } from '@/lib/auth/national-id';

/**
 * Creates a ready-to-use login for a teacher directly - no invite link.
 * The teacher signs in with an ID number (or a real email) plus the center
 * code. All permission rules live in lib/accounts/provision.ts, shared with
 * the mobile API, so both platforms behave identically. The sign-in goes back to
 * the form, which shows it once (NewAccountForm).
 */
export async function createTeacherDirectly(prev: NewAccountState, formData: FormData): Promise<NewAccountState> {
  const orgId = formData.get('orgId') as string;
  const fullName = (formData.get('fullName') as string)?.trim();
  const identifier = (formData.get('identifier') as string)?.trim();
  const phone = (formData.get('phone') as string)?.trim();
  const whatsapp = (formData.get('whatsapp') as string)?.trim();
  const password = formData.get('password') as string;
  const nationalId = nationalIdField(formData.get('nationalId'));
  if (nationalId === undefined) {
    return accountFailed(prev, (await staffStrings()).students.nationalIdInvalid);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return redirect('/login' as never);

  try {
    await provisionTeacher(createAdminClient(), user.id, { orgId, fullName, identifier, password, phone, whatsapp, nationalId }, { owner: await isPlatformOwner(supabase) });
  } catch (e) {
    const message = e instanceof AccountError ? e.message : (await staffStrings()).students.createFailed;
    return accountFailed(prev, message);
  }

  return accountCreated(identifier, password);
}
