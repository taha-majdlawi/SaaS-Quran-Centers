'use client';

import { useActionState } from 'react';
import type { Dictionary } from '@/lib/i18n/dictionaries/ar';
import { fmt } from '@/lib/i18n/config';
import { authInputClass, authLabelClass, authButtonClass } from '@/components/auth-styles';
import { SubmitButton } from '@/components/submit-button';
import { GoogleButton, OrLine } from '@/components/google-button';
import { signUpAndCreateOrganization } from './actions';

/** The new center's form. After an error it keeps everything that was typed except the password. */
export function SignupForm({
  s,
  c,
  or,
  google,
  offer,
}: {
  s: Dictionary['signup'];
  c: Pick<Dictionary['common'], 'centerLink' | 'email' | 'password'>;
  or: string;
  /** "Sign up with Google" is available */
  google: boolean;
  offer: 'gaza' | null;
}) {
  const [state, action] = useActionState(signUpAndCreateOrganization, null);
  const v = state?.values;

  if (state?.sent) {
    // "Confirm email" is on: the rest happens from the link in the email
    return (
      <p role="status" className="rounded-lg bg-green-50 px-3 py-3 text-center text-sm text-green-700">
        {fmt(s.checkEmail, { email: state.sent })}
      </p>
    );
  }

  return (
    // React clears a form after its action; a new one per attempt starts from the typed values
    <form key={state?.attempt ?? 0} action={action} className="flex flex-col gap-3">
      {offer && <input type="hidden" name="offer" value={offer} />}
      <label className={authLabelClass}>
        {s.fullName}
        <input name="fullName" defaultValue={v?.fullName} required minLength={2} maxLength={120} autoComplete="name" placeholder={s.fullNamePlaceholder} className={`mt-1 ${authInputClass}`} />
      </label>

      <label className={authLabelClass}>
        {s.phone}
        <input
          type="tel"
          name="phone"
          defaultValue={v?.phone}
          required
          dir="ltr"
          autoComplete="tel"
          inputMode="tel"
          placeholder="+970 59 000 0000"
          className={`mt-1 ${authInputClass}`}
        />
        <span className="mt-1 block text-xs font-normal text-gray-500">{s.phoneHint}</span>
      </label>

      <label className={authLabelClass}>
        {s.orgName}
        <input name="orgName" defaultValue={v?.orgName} required placeholder={s.orgNamePlaceholder} className={`mt-1 ${authInputClass}`} />
      </label>

      <label className={authLabelClass}>
        {c.centerLink}
        {/* a web address reads left-to-right in every language */}
        <div dir="ltr" className="mt-1 flex items-center overflow-hidden rounded-lg border border-gray-300 text-sm">
          <input name="slug" defaultValue={v?.slug} required pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="alnoor" className="w-full px-3 py-2.5 outline-none" />
          <span className="whitespace-nowrap bg-gray-50 px-3 py-2.5 text-gray-500">.bustan-alquran.com</span>
        </div>
      </label>

      <label className={authLabelClass}>
        {c.email}
        <input type="email" name="email" defaultValue={v?.email} required dir="ltr" className={`mt-1 ${authInputClass}`} />
      </label>

      <label className={authLabelClass}>
        {c.password}
        <input type="password" name="password" required minLength={8} className={`mt-1 ${authInputClass}`} />
      </label>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-center text-sm text-red-600">
          {state.error}
        </p>
      )}
      <SubmitButton className={`mt-2 ${authButtonClass}`} pendingText={s.creating}>
        {s.submit}
      </SubmitButton>
      {/* the same center name and link, with a Google account instead of email + password */}
      {google && (
        <>
          <OrLine text={or} />
          <GoogleButton label={s.google} pendingText={s.creating} name="with" value="google" />
        </>
      )}
    </form>
  );
}
