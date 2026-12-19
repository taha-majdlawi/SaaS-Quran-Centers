'use server';

import { redirect } from '@/lib/platform/redirect';
import { createClient } from '@/lib/supabase/server';
import { getI18n } from '@/lib/i18n/server';
import { fmt } from '@/lib/i18n/config';
import { confirmUrl, isExistingAccount, type PendingSignup } from '@/lib/auth/signup';
import { tooManyAuthRequests } from '@/lib/auth/throttle';
import { EMAIL_WEIGHT } from '@/lib/rate-limit';

// Joining a center from an invitation link. The account is always the invited email's (the
// database refuses any other - 0097): a new password for a new account, the account's own
// password for an existing one, or "confirm" when that very account is already signed in.

const back = (token: string, extra = '') => `/join?token=${encodeURIComponent(token)}${extra}` as never;
const err = (token: string, message: string, mode?: 'signin'): never =>
  back(token, `${mode ? `&mode=${mode}` : ''}&error=${encodeURIComponent(message)}`);

/** The invitation itself (email, and the name the admin entered) - never from the form. */
async function invitation(token: string): Promise<{ email: string; fullName: string | null } | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc('get_invitation', { invite_token: token });
  const inv = (data as { email: string | null; valid: boolean; full_name: string | null }[] | null)?.[0];
  return inv?.valid && inv.email ? { email: inv.email, fullName: inv.full_name?.trim() || null } : null;
}

async function invitedEmail(token: string): Promise<string | null> {
  return (await invitation(token))?.email ?? null;
}

/** Invitee has no account yet - create one with their own password, then accept. */
export async function signUpAndAcceptInvitation(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  const { t } = await getI18n();
  // a new account may send a confirmation email
  if (await tooManyAuthRequests(EMAIL_WEIGHT)) return redirect(err(token, t.common.tooManyRequests));
  const inv = await invitation(token);
  if (!inv) return redirect(back(token));
  const email = inv.email;
  // the official name the admin entered wins; otherwise the invitee's own
  const fullName = inv.fullName ?? String(formData.get('fullName') ?? '').trim().slice(0, 120);
  if (!fullName) return redirect(err(token, t.join.nameRequired));
  // the form asks for 8, but only the browser checked it
  if (password.length < 8) return redirect(err(token, t.reset.errorShort));
  if (password !== confirm) return redirect(err(token, t.join.passwordsDiffer));

  const supabase = await createClient();
  // with "Confirm email" on, /confirm accepts the invitation from what waits here; the name
  // becomes the profile's (handle_new_auth_user reads full_name)
  const pending: PendingSignup & { full_name: string } = { pending_invite: token, full_name: fullName };
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: { data: pending, emailRedirectTo: confirmUrl() },
  });
  if (signUpError) return redirect(err(token, signUpError.message));

  // the email already has an account: its own password, on the sign-in form
  if (isExistingAccount(signUpData.user)) return redirect(err(token, t.join.errorEmailHasAccount, 'signin'));

  if (!signUpData.session) {
    // "Confirm email" is on: the link in the email accepts the invitation (/confirm)
    return redirect(back(token, `&sent=${encodeURIComponent(email)}`));
  }

  const { error: acceptError } = await supabase.rpc('accept_invitation', { invite_token: token });
  if (acceptError) return redirect(err(token, acceptError.message));
  await supabase.auth.updateUser({ data: { pending_invite: null } satisfies PendingSignup });
  return redirect('/dashboard');
}

/** Invitee already has an account (e.g. a teacher at another center): its password, then accept. */
export async function signInAndAcceptInvitation(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const password = String(formData.get('password') ?? '');
  const { t } = await getI18n();
  if (await tooManyAuthRequests()) return redirect(err(token, t.common.tooManyRequests, 'signin'));
  const email = await invitedEmail(token);
  if (!email) return redirect(back(token));

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) return redirect(err(token, t.join.errorWrongPassword, 'signin'));

  const { error } = await supabase.rpc('accept_invitation', { invite_token: token });
  if (error) {
    await supabase.auth.signOut();
    return redirect(err(token, error.message, 'signin'));
  }
  return redirect('/dashboard');
}

/** The invited account is the one signed in - just accept. */
export async function acceptInvitationForCurrentUser(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const supabase = await createClient();
  const { error } = await supabase.rpc('accept_invitation', { invite_token: token });
  if (error) {
    const { t } = await getI18n();
    const email = await invitedEmail(token);
    return redirect(err(token, error.code === '42501' && email ? fmt(t.join.errorOtherEmail, { invited: `\u2068${email}\u2069` }) : error.message));
  }
  return redirect('/dashboard');
}

/** Another account is signed in (often the admin who made the link): sign out, back to the invitation. */
export async function signOutForInvitation(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: 'local' });
  return redirect(back(token));
}
