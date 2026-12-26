import { GrowingTree } from '@/components/growing-tree';
import { AuthCard } from '@/components/auth-card';
import { getI18n } from '@/lib/i18n/server';
import { validOffer } from '@/lib/auth/signup';
import { SignupForm } from './signup-form';
import { googleEnabled } from '@/lib/auth/google-enabled';
import { Check } from 'lucide-react';

// Creates the auth user AND the organization + first admin membership in
// one step (see supabase/migrations/0010_self_serve_signup.sql), then sends
// the new admin straight to their own subdomain's dashboard.
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string; offer?: string }> }) {
  const { error, offer } = await searchParams;
  const plan = validOffer(offer);
  const { t } = await getI18n();
  const google = await googleEnabled();

  return (
    <>
      <GrowingTree />
      <AuthCard
        title={t.common.registerCenter}
        subtitle={t.signup.subtitle}
        error={error}
        footer={
          <>
            {t.signup.haveCenter}{' '}
            <a href="/login" className="font-semibold text-brand">
              {t.signup.signIn}
            </a>
          </>
        }
      >
        <ul className="mb-6 flex flex-col gap-2 text-sm text-gray-600">
          {t.signup.benefits.map((b) => (
            <li key={b} className="flex items-start gap-2">
              <Check size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden />
              <span>{b}</span>
            </li>
          ))}
        </ul>

        {plan && <p className="mb-5 rounded-lg border border-brand/30 bg-brand/5 px-3 py-2.5 text-sm leading-6 text-gray-700">{t.gaza.signupNote}</p>}

        <SignupForm s={t.signup} c={{ centerLink: t.common.centerLink, email: t.common.email, password: t.common.password }} or={t.login.or} google={google} offer={plan} />
      </AuthCard>
    </>
  );
}
