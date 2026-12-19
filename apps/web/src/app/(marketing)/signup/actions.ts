'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getI18n } from '@/lib/i18n/server';
import { confirmUrl, isExistingAccount, productUrl, validSlug, type PendingSignup } from '@/lib/auth/signup';
import { tooManyAuthRequests } from '@/lib/auth/throttle';
import { EMAIL_WEIGHT } from '@/lib/rate-limit';

/** A mobile number as people type it: optional +, digits, spaces, dashes, brackets (same rule as _clean_phone, 0082). */
const PHONE = /^\+?[0-9][0-9 ()-]{6,24}$/;

export async function signUpAndCreateOrganization(formData: FormData) {
  const orgName = (formData.get('orgName') as string)?.trim();
  const slug = (formData.get('slug') as string)?.trim().toLowerCase();
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;
  const fullName = ((formData.get('fullName') as string) ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const phone = ((formData.get('phone') as string) ?? '').trim().slice(0, 30);
  const { t } = await getI18n();

  // a new center sends a confirmation email: a few a minute per visitor at most
  if (await tooManyAuthRequests(EMAIL_WEIGHT)) redirect(`/signup?error=${encodeURIComponent(t.common.tooManyRequests)}`);

  if (!orgName || !slug || !email || !password || !fullName || !phone) {
    redirect(`/signup?error=${encodeURIComponent(t.signup.errorRequired)}`);
  }
  if (fullName.length < 2) redirect(`/signup?error=${encodeURIComponent(t.signup.errorName)}`);
  if (!PHONE.test(phone)) redirect(`/signup?error=${encodeURIComponent(t.signup.errorPhone)}`);
  if (!validSlug(slug)) {
    redirect(
      `/signup?error=${encodeURIComponent(t.signup.errorSlug)}`,
    );
  }

  const supabase = await createClient();

  // taken already: say so now, not after the email round-trip (a visitor cannot read
  // organizations, so the server looks - only whether this one link exists)
  const { data: taken } = await createAdminClient().from('organizations').select('id').eq('slug', slug).maybeSingle();
  if (taken) redirect(`/signup?error=${encodeURIComponent(t.signup.errorSlugTaken)}`);

  // with "Confirm email" on, the center is created by /confirm from what waits here
  // the director's name and phone go with the account: the profile gets them at once (0104)
  const pending: PendingSignup = { pending_org_name: orgName, pending_org_slug: slug };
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
    redirect(`/signup?error=${encodeURIComponent(message)}`);
  }

  let session = signUpData.session;
  if (isExistingAccount(signUpData.user)) {
    // the email already has an account (Supabase made nothing and sent nothing): with that
    // account's own password the new center is simply created for it - no email needed
    const { data: signIn } = await supabase.auth.signInWithPassword({ email, password });
    if (!signIn.session) redirect(`/signup?error=${encodeURIComponent(t.signup.errorEmailHasAccount)}`);
    session = signIn.session;
  }

  if (!session) {
    // "Confirm email" is on: the link in the email finishes the center (/confirm)
    redirect(`/signup?sent=${encodeURIComponent(email)}`);
  }

  // an existing account (or one made before 0104) gets the name and phone written here
  await supabase.rpc('set_my_profile', { p_full_name: fullName, p_phone: phone, p_whatsapp: phone });

  const { error: orgError } = await supabase.rpc('create_organization_with_owner', {
    org_name: orgName,
    org_slug: slug,
  });

  if (orgError) {
    const message = orgError.code === '23505' ? t.signup.errorSlugTaken : orgError.message;
    redirect(`/signup?error=${encodeURIComponent(message)}`);
  }

  await supabase.auth.updateUser({ data: { pending_org_name: null, pending_org_slug: null } satisfies PendingSignup });
  redirect(productUrl('/dashboard', slug) as never);
}
