import type { Metadata } from 'next';
import { Mail, MessageCircle } from 'lucide-react';
import { PlatformLogo } from '@/components/org-logo';
import { getI18n } from '@/lib/i18n/server';
import { LanguageSwitcher } from '@/lib/i18n/client';
import { LOCALES, fmt } from '@/lib/i18n/config';
import { CONTACT } from '@/lib/ai/knowledge';
import { feeText, getSteadfastOffer, monthsText } from '@/lib/steadfast/offer';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: `${t.gaza.title} | ${t.common.brand}`,
    description: t.gaza.metaDescription,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/gaza?lang=${l}`])) },
  };
}

const container = 'mx-auto w-full max-w-4xl px-5 sm:px-8';

/**
 * «خطة تعزيز الصمود»: the plan for the centers of the Gaza Strip (0110). Anyone may read this
 * page; a center gets the plan by applying from its own dashboard and the owner's approval.
 */
export default async function GazaPlanPage() {
  const [{ t }, offer] = await Promise.all([getI18n(), getSteadfastOffer()]);
  const g = t.gaza;
  const open = !!offer?.open;
  const vars = offer
    ? {
        months: monthsText(offer.free_months, g.months),
        free: monthsText(offer.free_months, g.monthsAlone),
        price: feeText(offer),
        students: offer.max_students ?? '∞',
        teachers: offer.max_teachers ?? '∞',
      }
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#FBFAF6] text-gray-800">
      <header className="border-b border-black/10">
        <div className={`${container} flex items-center justify-between gap-3 py-3`}>
          <a href="/" className="flex items-center gap-2 font-bold text-brand">
            <PlatformLogo size={34} />
            {t.common.brand}
          </a>
          <div className="flex items-center gap-3 text-sm">
            <LanguageSwitcher />
            <a href="/login" className="whitespace-nowrap text-gray-600 hover:text-brand">
              {t.common.login}
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className={`${container} pt-14 sm:pt-20`}>
          <p className="border-s-2 border-brand ps-3 text-sm font-semibold text-brand">{g.badge}</p>
          <h1 className="mt-4 text-4xl font-extrabold leading-tight text-gray-900 sm:text-5xl sm:leading-tight">{g.title}</h1>
          {vars && open ? (
            <p className="mt-5 max-w-2xl text-lg leading-9 text-gray-700">{fmt(g.lead, vars)}</p>
          ) : (
            <p className="mt-5 max-w-2xl rounded-md border border-amber-200 bg-amber-50 px-4 py-3 leading-8 text-amber-900">{g.closed}</p>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            {open && (
              <a href="/signup?offer=gaza" className="rounded-md bg-brand px-6 py-3 font-bold text-white transition hover:bg-brand/90">
                {g.cta}
              </a>
            )}
            <a
              href={CONTACT.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-md border border-gray-300 bg-white px-6 py-3 font-semibold transition hover:border-gray-500"
            >
              <MessageCircle size={18} className="text-brand" aria-hidden />
              {g.contact}
            </a>
          </div>
          {open && <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-600">{g.haveCenter}</p>}
        </section>

        {vars && open && (
          <>
            <section className={`${container} pt-14`}>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-8 border-y border-black/15 py-8 md:grid-cols-4">
                {g.facts.map((x) => (
                  <div key={x.label} className="flex flex-col-reverse justify-end gap-1">
                    <dt className="text-sm leading-6 text-gray-600">{x.label}</dt>
                    <dd className="text-2xl font-extrabold text-gray-900 sm:text-3xl">{fmt(x.value, vars)}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className={`${container} pt-16`}>
              <h2 className="text-2xl font-extrabold text-gray-900 sm:text-3xl">{g.stepsTitle}</h2>
              <ol className="mt-6 grid gap-8 md:grid-cols-3">
                {g.steps.map((x, i) => (
                  <li key={x.title} className="border-t border-black/15 pt-4">
                    <h3 className="font-bold text-gray-900">
                      <span className="me-2 text-brand">{i + 1}</span>
                      {x.title}
                    </h3>
                    <p className="mt-1 text-sm leading-7 text-gray-600">{x.body}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section className={`${container} pt-16`}>
              <h2 className="text-2xl font-extrabold text-gray-900 sm:text-3xl">{g.faqTitle}</h2>
              <dl className="mt-6 border-b border-black/15">
                {g.faq.map((x) => (
                  <div key={x.q} className="border-t border-black/15 py-5">
                    <dt className="font-bold text-gray-900">{fmt(x.q, vars)}</dt>
                    <dd className="mt-2 max-w-3xl text-sm leading-7 text-gray-600">{fmt(x.a, vars)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </>
        )}
      </main>

      <footer className={`${container} mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-black/10 py-8 text-sm text-gray-500`}>
        <a href="/" className="hover:text-brand">
          {t.common.brand}
        </a>
        <a href={`mailto:${CONTACT.email}`} className="flex items-center gap-2 hover:text-brand" dir="ltr">
          <Mail size={16} aria-hidden />
          {CONTACT.email}
        </a>
      </footer>
    </div>
  );
}
