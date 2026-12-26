'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getI18n } from '@/lib/i18n/server';
import { confirmUrl, firstPage, isExistingAccount, productUrl, validOffer, validSlug, type PendingSignup } from '@/lib/auth/signup';
import { signUpWithGoogle } from '@/lib/auth/google';
import { tooManyAuthRequests } from '@/lib/auth/throttle';
import type { SignupState } from './state';

/** A mobile number as people type it: optional +, digits, spaces, dashes, brackets (same rule as _clean_phone, 0082). */
const PHONE = /^\+?[0-9][0-9 ()-]{6,24}$/;

/**
 * The sign-up form (signup-form.tsx, useActionState). An error comes back with what was typed,
 * so nothing but the password has to be typed again; success leaves for the new center.
 */
export async function signUpAndCreateOrganization(prev: SignupState, formData: FormData): Promise<SignupState> {
  const text = (k: string) => String(formData.get(k) ?? '').trim();
  const orgName = text('orgName');
  const slug = text('slug').toLowerCase();
  const email = text('email');
  const password = String(formData.get('password') ?? '');
  const fullName = text('fullName').replace(/\s+/g, ' ').slice(0, 120);
  const phone = text('phone').slice(0, 30);
  const offer = validOffer(formData.get('offer'));
  const { t } = await getI18n();
  const fail = (error: string): SignupState => ({
    error,
    attempt: (prev?.attempt ?? 0) + 1,
    // never the password
    values: { orgName, slug, email, fullName, phone },
  });

  // the second button: the same center, with a Google account
  if (formData.get('with') === 'google') return fail((await signUpWithGoogle({ orgName, slug, offer })).error);

  if (!orgName || !slug || !email || !password || !fullName || !phone) return fail(t.signup.errorRequired);
  if (fullName.length < 2) return fail(t.signup.errorName);
  if (!PHONE.test(phone)) return fail(t.signup.errorPhone);
  if (!validSlug(slug)) return fail(t.signup.errorSlug);

  // a new center sends a confirmation email: so many a minute from one address (a typo does not count)
  if (await tooManyAuthRequests('email')) return fail(t.common.tooManyRequests);

  const supabase = await createClient();

  // taken already: say so now, not after the email round-trip (a visitor cannot read
  // organizations, so the server looks - only whether this one link exists)
  const { data: taken } = await createAdminClient().from('organizations').select('id').eq('slug', slug).maybeSingle();
  if (taken) return fail(t.signup.errorSlugTaken);

  // with "Confirm email" on, the center is created by /confirm from what waits here
  // the director's name and phone go with the account: the profile gets them at once (0104)
  const pending: PendingSignup = { pending_org_name: orgName, pending_org_slug: slug, pending_offer: offer };
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { ...pending, full_name: fullName, phone }, emailRedirectTo: confirmUrl() },
  });

  if (signUpError) {
    // Supabase answers in English; the two common cases get the viewer's language
    const message = /already registered/i.test(signUpError.message)
      ? t.signup.errorEmailTaken
      : /password/i.test(signUpError.message)
        ? t.signup.errorWeakPassword
        : signUpError.message;
    return fail(message);
  }

  let session = signUpData.session;
  if (isExistingAccount(signUpData.user)) {
    // the email already has an account (Supabase made nothing and sent nothing): with that
    // account's own password the new center is simply created for it - no email needed
    const { data: signIn } = await supabase.auth.signInWithPassword({ email, password });
    if (!signIn.session) return fail(t.signup.errorEmailHasAccount);
    session = signIn.session;
  }

  if (!session) {
    // "Confirm email" is on: the link in the email finishes the center (/confirm)
    return { sent: email, attempt: 0 };
  }

  // an existing account (or one made before 0104) gets the name and phone written here
  await supabase.rpc('set_my_profile', { p_full_name: fullName, p_phone: phone, p_whatsapp: phone });

  const { error: orgError } = await supabase.rpc('create_organization_with_owner', {
    org_name: orgName,
    org_slug: slug,
  });

  if (orgError) {
    const message = orgError.code === '23505' ? t.signup.errorSlugTaken : orgError.message;
    return fail(message);
  }

  await supabase.auth.updateUser({ data: { pending_org_name: null, pending_org_slug: null, pending_offer: null } satisfies PendingSignup });
  redirect(productUrl(firstPage(offer), slug) as never);
}
