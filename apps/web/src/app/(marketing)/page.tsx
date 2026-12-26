import { GrowingTree } from '@/components/growing-tree';
import type { Metadata } from 'next';
import { getI18n } from '@/lib/i18n/server';
import { LanguageSwitcher } from '@/lib/i18n/client';
import { LOCALES, fmt } from '@/lib/i18n/config';
import { createClient } from '@/lib/supabase/server';
import { QuranFont } from '@/components/quran-font';
import { RevealOnScroll } from '@/components/reveal-on-scroll';
import { SiteChat } from '@/components/site-chat';
import { CONTACT } from '@/lib/ai/knowledge';
import { feeText, getSteadfastOffer, monthsText, visitorCountry } from '@/lib/steadfast/offer';
import {
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  BookOpen,
  BookOpenCheck,
  Check,
  ClipboardCheck,
  Globe,
  GraduationCap,
  Handshake,
  HeartHandshake,
  Landmark,
  LayoutDashboard,
  Leaf,
  Lock,
  type LucideIcon,
  Mail,
  MapPin,
  MessageCircle,
  Mic,
  Plus,
  Smartphone,
  Sparkles,
  Sprout,
  Star,
  TreeDeciduous,
  Trees,
  Users,
  Wallet,
} from 'lucide-react';

// The page's icons - line icons in the brand colour (the texts name them by key).
const ICONS: Record<string, LucideIcon> = {
  book: BookOpen, attendance: ClipboardCheck, award: Award, family: Users, phone: Smartphone, chart: BarChart3, bell: Bell,
  globe: Globe, admin: LayoutDashboard, teacher: GraduationCap, student: BookOpenCheck, guardian: HeartHandshake,
  sprout: Sprout, leaf: Leaf, tree: TreeDeciduous, trees: Trees, lock: Lock, landmark: Landmark, handshake: Handshake, star: Star,
  mic: Mic, certificate: BadgeCheck, wallet: Wallet, sparkles: Sparkles,
};
function Icon({ name, size = 22, className = '' }: { name: string; size?: number; className?: string }) {
  const C = ICONS[name] ?? BookOpen;
  return <C size={size} strokeWidth={1.75} className={className} aria-hidden />;
}

// The platform's own marketing page (a center's public page lives at
// app/(tenant)/[org]/page.tsx). Written in the platform's garden voice:
// بذرة -> غرسة -> شجرة -> بستان. Plan prices come live from public_plans()
// (0068), so they always match what the owner set in the console.

// search engines index every language version (?lang= also renders directly in it)
export const metadata: Metadata = {
  alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/?lang=${l}`])) },
};

interface PublicPlan {
  code: string;
  name: string;
  price_cents: number;
  yearly_price_cents: number | null;
  currency: string;
  max_students: number | null;
  max_teachers: number | null;
}

const price = (cents: number, currency: string) =>
  currency === 'USD' ? `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : `${(cents / 100).toLocaleString('en-US')} ${currency}`;

interface PlatformStats {
  centers: number;
  students: number;
  teachers: number;
  circles: number;
  recitations: number;
  recitations_30d: number;
  attendance_records: number;
  serd_sessions: number;
}

const container = 'mx-auto w-full max-w-6xl px-5 sm:px-8';

export default async function MarketingHomePage() {
  const { t, locale } = await getI18n();
  const m = t.marketing;
  const supabase = await createClient();
  // plans and the live platform counts (0103) together; either failing only hides its section
  const fromPalestine = (await visitorCountry()) === 'PS';
  const [plansRes, statsRes, offer] = await Promise.all([
    supabase.rpc('public_plans'),
    supabase.rpc('public_platform_stats'),
    fromPalestine ? getSteadfastOffer() : null,
  ]);
  const plans = (plansRes.data ?? []) as PublicPlan[];
  const stats = ((statsRes.data ?? []) as PlatformStats[])[0] ?? null;
  const num = new Intl.NumberFormat('en-US'); // the same digits as the prices and facts
  const statCards = stats
    ? (
        [
          { v: stats.centers, label: m.stats.centers, icon: 'landmark' },
          { v: stats.students, label: m.stats.students, icon: 'student' },
          { v: stats.teachers, label: m.stats.teachers, icon: 'teacher' },
          { v: stats.circles, label: m.stats.circles, icon: 'family' },
          { v: stats.recitations, label: m.stats.recitations, icon: 'book' },
          { v: stats.attendance_records, label: m.stats.attendance, icon: 'attendance' },
        ] as const
      ).filter((c) => Number(c.v) > 0)
    : [];

  return (
    <div className="relative isolate min-h-screen overflow-x-hidden text-gray-800">
      {/* the photo stays put behind the whole page; the sections scroll over it */}
      <div aria-hidden className="fixed inset-0 -z-10 bg-[#5a1414]">
        <picture>
          <source media="(min-width: 1024px)" srcSet="/marketing/hero-wide.webp" type="image/webp" />
          <source media="(min-width: 1024px)" srcSet="/marketing/hero-wide.jpg" />
          <source srcSet="/marketing/hero-phone.webp" type="image/webp" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/marketing/hero-phone.jpg"
            alt=""
            fetchPriority="high"
            decoding="async"
            className="ken-burns h-full w-full object-cover object-[50%_30%] lg:object-[15%_50%]"
          />
        </picture>
      </div>
      <span className="sr-only">{m.heroImageAlt}</span>
      <RevealOnScroll />
      <GrowingTree over />
      {/* visitors from Palestine see the Gaza plan first (0110); everyone finds it under the prices */}
      {offer?.open && (
        <a href="/gaza" className="block bg-brand px-5 py-2.5 text-center text-sm font-semibold leading-6 text-white">
          {fmt(t.gaza.banner, { months: monthsText(offer.free_months, t.gaza.months), price: feeText(offer) })}{' '}
          <span className="underline underline-offset-4">{t.gaza.bannerCta}</span>
        </a>
      )}
      {/* header */}
      <header className="sticky top-0 z-20 border-b border-black/5 bg-[#FBFAF6]/90 backdrop-blur">
        <div className={`${container} flex items-center justify-between gap-3 py-3`}>
          <a href="/" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt="" width={36} height={36} className="rounded-lg" />
            <span className="whitespace-nowrap text-lg font-bold text-brand">{t.common.brand}</span>
          </a>
          <nav className="hidden items-center gap-6 text-sm text-gray-600 md:flex">
            <a href="#about" className="link-underline hover:text-brand">{m.nav.about}</a>
            <a href="#features" className="link-underline hover:text-brand">{m.nav.features}</a>
            <a href="#how" className="link-underline hover:text-brand">{m.nav.how}</a>
            <a href="#pricing" className="link-underline hover:text-brand">{m.nav.pricing}</a>
            <a href="#faq" className="link-underline hover:text-brand">{m.nav.faq}</a>
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <LanguageSwitcher />
            <a href="/login" className="whitespace-nowrap text-gray-600 hover:text-brand">
              {t.common.login}
            </a>
            <a href="/signup" className="hidden whitespace-nowrap rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand/90 sm:inline-block">
              {t.common.registerCenter}
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* hero: a teacher hearing his student, the photo filling the screen */}
        {/* phones: the photo, then the words on the page colour; wide screens: the words over the photo */}
        <section className="relative">
          {/* phones: the photo shows through this space, with where it was taken */}
          <div className="relative h-[62svh] lg:hidden">
            <p className="absolute bottom-3 right-3 max-w-[85%] rounded-full bg-black/55 px-3 py-1 text-[11px] text-white">
              <MapPin size={12} className="-mt-0.5 me-1 inline" aria-hidden />
              {m.heroImageCaption}
            </p>
          </div>
          <p className="absolute bottom-5 right-6 z-10 hidden rounded-full bg-black/55 px-3 py-1 text-xs text-white lg:block">
            <MapPin size={12} className="-mt-0.5 me-1 inline" aria-hidden />
            {m.heroImageCaption}
          </p>
          {/* shade only behind the words (right on wide screens); the two people on the left stay bright */}
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-0 hidden bg-[linear-gradient(to_left,rgba(28,10,26,0.82)_0%,rgba(28,10,26,0.62)_26%,rgba(28,10,26,0.22)_44%,transparent_56%)] lg:block" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-24 bg-gradient-to-t from-black/25 to-transparent lg:block" />

          <div className="bg-[#FBFAF6] lg:bg-transparent">
          <div className={`${container} relative lg:flex lg:min-h-[calc(100svh-4rem)] lg:items-center`}>
            {/* the words keep to the right, over the carpet, so the two people stay clear on the left */}
            <div className="flex flex-col items-start gap-5 py-10 lg:ml-auto lg:max-w-[min(32rem,38vw)] lg:py-20 lg:text-white">
              <span style={{ '--d': '80ms' } as React.CSSProperties} className="hero-in border-s-2 border-brand ps-3 text-sm font-semibold text-brand lg:border-white/70 lg:text-white/90">{m.badge}</span>
              <h1 style={{ '--d': '180ms' } as React.CSSProperties} className="hero-in text-4xl font-extrabold leading-tight text-gray-900 sm:text-5xl sm:leading-tight lg:text-white lg:drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
                {m.heroTitle}
              </h1>
              <p style={{ '--d': '300ms' } as React.CSSProperties} className="hero-in text-lg leading-8 text-gray-600 lg:text-white/90 lg:drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)]">{m.heroBody}</p>
              <div style={{ '--d': '420ms' } as React.CSSProperties} className="hero-in flex flex-wrap gap-3">
                <a href="/signup" className="rounded-md bg-brand px-6 py-3 text-base font-bold text-white transition hover:bg-brand/90">
                  {m.ctaPrimary}
                </a>
                <a href="/login" className="rounded-md border border-gray-300 bg-white px-6 py-3 text-base font-semibold text-gray-800 transition hover:border-gray-500 lg:border-white/70 lg:bg-transparent lg:text-white lg:hover:bg-white/10">
                  {m.ctaSecondary}
                </a>
              </div>
              <p style={{ '--d': '520ms' } as React.CSSProperties} className="hero-in text-sm text-gray-500 lg:text-white/75">{m.heroNote}</p>
              <div style={{ '--d': '600ms' } as React.CSSProperties} className="hero-in">
                <StoreBadges m={m} small />
              </div>
            </div>
          </div>
          </div>
        </section>

        {/* everything below passes over the photo: a light veil lets it show faintly through */}
        <div className="bg-[#FBFAF6]/[0.86]">

        {/* live numbers, straight from the database (0103) - shown only once there is something to count */}
        {statCards.length > 0 && (
          <section id="numbers" className="border-y border-black/10 bg-white/70">
            <div className={`${container} py-12`}>
              <h2 data-reveal className="text-xl font-extrabold text-gray-900">{m.stats.title}</h2>
              <dl className="mt-6 grid grid-cols-2 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
                {statCards.map((c, i) => (
                  <div key={c.label} data-reveal style={{ '--d': `${i * 70}ms` } as React.CSSProperties} className="border-s border-black/15 ps-4">
                    <dd className="text-3xl font-extrabold tabular-nums text-gray-900">{num.format(Number(c.v))}</dd>
                    <dt className="mt-1 text-sm text-gray-600">{c.label}</dt>
                  </div>
                ))}
              </dl>
              <p className="mt-6 text-xs text-gray-500">{m.stats.body}</p>
            </div>
          </section>
        )}

        {/* verse */}
        <section className="border-y border-black/10 bg-white/70">
          <QuranFont>
            <div data-reveal className={`${container} flex flex-col items-center gap-2 py-10 text-center`}>
              <p dir="rtl" lang="ar" className="font-quran text-2xl leading-[2.4] text-ink sm:text-3xl">
                {m.verse}
              </p>
              <p className="mt-3 text-sm text-gray-500">{m.verseRef}</p>
            </div>
          </QuranFont>
        </section>

        {/* about the platform */}
        <section id="about" className={`${container} scroll-mt-20 py-20`}>
          <div className="grid gap-12 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
            <div data-reveal>
              <span className="border-s-2 border-brand ps-3 text-sm font-semibold text-brand">{m.about.kicker}</span>
              <h2 className="mt-4 text-3xl font-extrabold text-gray-900 sm:text-4xl">{m.about.title}</h2>
              <p className="mt-5 text-lg font-semibold leading-9 text-gray-800">{m.about.lead}</p>
              {m.about.body.map((para) => (
                <p key={para} className="mt-4 leading-8 text-gray-600">{para}</p>
              ))}
            </div>
            <div data-reveal style={{ '--d': '120ms' } as React.CSSProperties} className="grid grid-cols-2 content-start gap-x-8 gap-y-6">
              {m.about.facts.map((f) => (
                <div key={f.label} className="border-t border-black/15 pt-4">
                  <p className="text-4xl font-extrabold text-gray-900">{f.value}</p>
                  <p className="mt-2 text-sm leading-6 text-gray-600">{f.label}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-14 grid gap-x-10 gap-y-8 md:grid-cols-3">
            {m.about.pillars.map((x, i) => (
              <div key={x.title} data-reveal style={{ '--d': `${i * 100}ms` } as React.CSSProperties} className="border-t border-black/15 pt-5">
                <Icon name={x.icon} size={22} className="mb-3 text-brand" />
                <h3 className="mb-2 text-lg font-bold text-gray-900">{x.title}</h3>
                <p className="text-sm leading-7 text-gray-600">{x.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* features */}
        <section id="features" className="scroll-mt-20 py-20">
          <div className={container}>
            <SectionHead title={m.featuresTitle} body={m.featuresBody} />
            <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {m.features.map((f, i) => (
                <div key={f.title} data-reveal style={{ '--d': `${(i % 4) * 90}ms` } as React.CSSProperties} className="border-t border-black/15 pt-5">
                  <h3 className="mb-2 flex items-center gap-2 font-bold text-gray-900">
                    <Icon name={f.icon} size={18} className="shrink-0 text-brand" />
                    {f.title}
                  </h3>
                  <p className="text-sm leading-7 text-gray-600">{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* roles */}
        <section className="border-y border-black/10 bg-white/60 py-20">
          <div className={container}>
            <SectionHead title={m.rolesTitle} />
            <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
              {m.roles.map((r, i) => (
                <div key={r.title} data-reveal style={{ '--d': `${i * 90}ms` } as React.CSSProperties} className="border-t border-black/15 pt-5">
                  <Icon name={r.icon} size={22} className="mb-3 text-brand" />
                  <h3 className="mb-2 text-lg font-bold text-gray-900">{r.title}</h3>
                  <p className="text-sm leading-7 text-gray-600">{r.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* the mobile app, with the real store links */}
        <section className={`${container} pb-4`}>
          <div data-reveal className="flex flex-col gap-6 border-y border-black/15 py-10 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <h2 className="text-2xl font-extrabold text-gray-900 sm:text-3xl">{m.apps.title}</h2>
              <p className="mt-2 leading-7 text-gray-600">{m.apps.body}</p>
            </div>
            <StoreBadges m={m} className="shrink-0" />
          </div>
        </section>

        {/* how it works */}
        <section id="how" className={`${container} scroll-mt-20 py-20`}>
          <SectionHead title={m.stepsTitle} />
          <ol className="grid gap-x-10 gap-y-8 md:grid-cols-3">
            {m.steps.map((s, i) => (
              <li key={s.title} data-reveal style={{ '--d': `${i * 120}ms` } as React.CSSProperties} className="border-t-2 border-gray-900 pt-5">
                <span className="mb-3 block text-sm font-bold tabular-nums text-gray-400">{String(i + 1).padStart(2, '0')}</span>
                <h3 className="mb-2 text-xl font-bold text-gray-900">{s.title}</h3>
                <p className="text-sm leading-7 text-gray-600">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* pricing */}
        {plans.length > 0 && (
          <section id="pricing" className="scroll-mt-20 border-y border-black/10 bg-white/60 py-20">
            <div className={container}>
              <SectionHead title={m.pricingTitle} body={m.pricingBody} />
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {plans.map((p, i) => {
                  const stage = m.stages[Math.min(i, m.stages.length - 1)];
                  const highlight = i === 1;
                  const free = p.price_cents === 0;
                  const save = p.yearly_price_cents != null && p.price_cents > 0 ? Math.round((1 - p.yearly_price_cents / (p.price_cents * 12)) * 100) : 0;
                  return (
                    <div
                      key={p.code}
                      data-reveal
                      style={{ '--d': `${i * 90}ms` } as React.CSSProperties}
                      className={`relative flex flex-col rounded-lg border bg-white p-6 ${highlight ? 'border-brand ring-1 ring-brand' : 'border-black/15'}`}
                    >
                      {highlight && (
                        <span className="mb-3 text-xs font-bold text-brand">{m.recommended}</span>
                      )}
                      <Icon name={stage.icon} size={22} className="mb-3 text-brand" />
                      <h3 className="text-2xl font-extrabold text-gray-900">{locale === 'ar' ? p.name : stage.name}</h3>
                      <p className="mt-1 min-h-[3rem] text-sm text-gray-500">{stage.tagline}</p>
                      <div className="my-5">
                        {free ? (
                          <p className="text-3xl font-extrabold text-brand">{m.free}</p>
                        ) : (
                          <>
                            <p>
                              <span dir="ltr" className="text-3xl font-extrabold text-gray-900">
                                {price(p.price_cents, p.currency)}
                              </span>{' '}
                              <span className="text-sm text-gray-500">{m.perMonth}</span>
                            </p>
                            {p.yearly_price_cents != null && save > 0 && (
                              <p className="mt-1 text-xs font-semibold text-gray-600">{fmt(m.perYear, { price: price(p.yearly_price_cents, p.currency), pct: save })}</p>
                            )}
                          </>
                        )}
                      </div>
                      <ul className="mb-6 flex flex-col gap-2 text-sm text-gray-700">
                        <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden />{p.max_students != null ? fmt(m.students, { n: p.max_students }) : m.unlimitedStudents}</li>
                        <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden />{p.max_teachers != null ? fmt(m.teachers, { n: p.max_teachers }) : m.unlimitedTeachers}</li>
                        <li className="flex items-start gap-2"><Check size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden />{m.allFeatures}</li>
                      </ul>
                      <a
                        href="/signup"
                        className={`mt-auto rounded-md px-4 py-2.5 text-center text-sm font-bold transition ${highlight ? 'bg-brand text-white hover:bg-brand/90' : 'border border-gray-300 text-gray-800 hover:border-gray-500'}`}
                      >
                        {stage.cta}
                      </a>
                    </div>
                  );
                })}
              </div>
              <a href="/gaza" className="mt-8 inline-block font-semibold text-brand underline underline-offset-4 hover:no-underline">
                {t.gaza.pricingLink}
              </a>
            </div>
          </section>
        )}

        {/* trust */}
        <section className={`${container} py-20`}>
          <SectionHead title={m.trustTitle} />
          <div className="grid gap-x-10 gap-y-8 md:grid-cols-3">
            {m.trust.map((x, i) => (
              <div key={x.title} data-reveal style={{ '--d': `${i * 100}ms` } as React.CSSProperties} className="flex gap-3 border-t border-black/15 pt-5">
                <Icon name={x.icon} size={20} className="mt-0.5 shrink-0 text-brand" />
                <div>
                  <h3 className="mb-1 font-bold text-gray-900">{x.title}</h3>
                  <p className="text-sm leading-7 text-gray-600">{x.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* faq */}
        <section id="faq" className="scroll-mt-20 border-y border-black/10 bg-white/60 py-20">
          <div className="mx-auto max-w-3xl px-5 sm:px-8">
            <SectionHead title={m.faqTitle} />
            <div className="flex flex-col border-b border-black/15">
              {m.faq.map((f, i) => (
                <details key={f.q} data-reveal style={{ '--d': `${i * 70}ms` } as React.CSSProperties} className="group border-t border-black/15 py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-gray-900">
                    {f.q}
                    <Plus size={18} className="shrink-0 text-gray-500 transition group-open:rotate-45" aria-hidden />
                  </summary>
                  <p className="mt-3 text-sm leading-7 text-gray-600">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* contact */}
        <section id="contact" className={`${container} scroll-mt-20 pt-20`}>
          <div data-reveal className="grid gap-6 border-t border-black/15 pt-10 md:grid-cols-[1.2fr_1fr] md:items-center">
            <div>
              <h2 className="text-2xl font-extrabold text-gray-900 sm:text-3xl">{m.contact.title}</h2>
              <p className="mt-3 leading-8 text-gray-600">{m.contact.body}</p>
            </div>
            <div className="flex flex-col gap-3">
              <a href={CONTACT.whatsappLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-md border border-black/15 bg-white px-4 py-3 transition hover:border-gray-500">
                <MessageCircle size={20} className="shrink-0 text-brand" aria-hidden />
                <span className="hidden text-sm text-gray-500 sm:inline">{m.contact.whatsapp}</span>
                <span dir="ltr" className="ms-auto font-semibold text-gray-900">{CONTACT.whatsapp}</span>
              </a>
              <a href={`mailto:${CONTACT.email}`} className="flex items-center gap-3 rounded-md border border-black/15 bg-white px-4 py-3 transition hover:border-gray-500">
                <Mail size={20} className="shrink-0 text-brand" aria-hidden />
                <span className="hidden text-sm text-gray-500 sm:inline">{m.contact.email}</span>
                <span dir="ltr" className="ms-auto font-semibold text-gray-900">{CONTACT.email}</span>
              </a>
            </div>
          </div>
        </section>

        {/* final call */}
        <section className={`${container} py-20`}>
          <div data-reveal className="flex flex-col items-start gap-6 border-t-2 border-gray-900 pt-10 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-extrabold leading-snug text-gray-900 sm:text-4xl">{m.finalTitle}</h2>
              <p className="mt-4 leading-8 text-gray-600">{m.finalBody}</p>
            </div>
            <a href="/signup" className="shrink-0 rounded-md bg-brand px-7 py-3.5 font-bold text-white transition hover:bg-brand/90">
              {m.ctaPrimary}
            </a>
          </div>
        </section>
        </div>
      </main>

      <footer className="border-t border-black/5 bg-[#FBFAF6]/[0.94]">
        <div className={`${container} flex justify-center border-b border-black/5 py-6 sm:justify-start`}>
          <StoreBadges m={m} small />
        </div>
        <div className={`${container} flex flex-col items-center justify-between gap-3 py-8 text-sm text-gray-500 sm:flex-row`}>
          <span>{m.footer}</span>
          <div className="flex gap-4">
            <a href="/login" className="hover:text-brand">{t.common.login}</a>
            <a href="/signup" className="hover:text-brand">{t.common.registerCenter}</a>
            <a href="/privacy" className="hover:text-brand">{locale === 'ar' ? 'الخصوصية' : 'Privacy'}</a>
            <a href="/terms" className="hover:text-brand">{locale === 'ar' ? 'الشروط' : 'Terms'}</a>
          </div>
        </div>
      </footer>
      <SiteChat locale={locale} autoOpen />
    </div>
  );
}

function SectionHead({ title, body }: { title: string; body?: string }) {
  return (
    <div data-reveal className="mb-10 max-w-2xl">
      <h2 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">{title}</h2>
      {body && <p className="mt-3 leading-8 text-gray-600">{body}</p>}
    </div>
  );
}

/** The real store links (lib/ai/knowledge.ts CONTACT): black badges with each store's mark. */
function StoreBadges({ m, small = false, className = '' }: { m: Awaited<ReturnType<typeof getI18n>>['t']['marketing']; small?: boolean; className?: string }) {
  const box = `inline-flex items-center gap-2.5 rounded-lg bg-black text-white ring-1 ring-white/20 transition hover:bg-gray-800 ${small ? 'px-3.5 py-2' : 'px-4 py-2.5'}`;
  const ic = small ? 20 : 24;
  return (
    <div dir="ltr" className={`flex flex-wrap gap-3 ${className}`}>
      <a href={CONTACT.appStore} target="_blank" rel="noopener noreferrer" className={box} aria-label={m.apps.appStore}>
        <svg width={ic} height={ic} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <path d="M16.37 1.43c0 1.14-.42 2.2-1.25 3.06-.99 1.02-2.18 1.6-3.47 1.5-.02-.13-.03-.27-.03-.41 0-1.1.48-2.27 1.34-3.15.43-.44.97-.8 1.63-1.09.66-.28 1.28-.44 1.76-.47.01.19.02.38.02.56zm4.4 15.5c-.37.86-.8 1.65-1.3 2.38-.69 1-1.25 1.69-1.68 2.07-.67.62-1.39.94-2.16.96-.55 0-1.22-.16-1.99-.48-.78-.32-1.49-.48-2.15-.48-.69 0-1.42.16-2.21.48-.79.32-1.42.49-1.91.5-.74.03-1.48-.3-2.21-.98-.47-.41-1.06-1.12-1.77-2.13-.76-1.07-1.38-2.32-1.87-3.73-.52-1.53-.78-3.01-.78-4.45 0-1.65.36-3.07 1.07-4.26.56-.96 1.3-1.71 2.23-2.27.93-.56 1.93-.84 3.01-.86.59 0 1.36.18 2.32.54.95.36 1.56.54 1.83.54.2 0 .88-.21 2.04-.64 1.09-.39 2.02-.56 2.78-.49 2.05.17 3.6.98 4.62 2.44-1.84 1.11-2.75 2.67-2.73 4.68.02 1.56.58 2.86 1.69 3.89.5.48 1.06.85 1.68 1.11-.13.39-.28.77-.43 1.14z" />
        </svg>
        <span className="flex flex-col items-start leading-none">
          <span className="text-[10px] opacity-80">Download on the</span>
          <span className={`${small ? 'text-sm' : 'text-base'} font-semibold`}>App Store</span>
        </span>
      </a>
      <a href={CONTACT.googlePlay} target="_blank" rel="noopener noreferrer" className={box} aria-label={m.apps.googlePlay}>
        <svg width={ic} height={ic} viewBox="0 0 24 24" aria-hidden>
          <path fill="#00D7FE" d="M3.6 1.8 13.4 12l-9.8 10.2c-.36-.2-.6-.6-.6-1.1V2.9c0-.5.24-.9.6-1.1z" />
          <path fill="#FFCE00" d="m16.8 8.6-3.4 3.4 3.4 3.4 3.9-2.2c.84-.48.84-1.92 0-2.4l-3.9-2.2z" />
          <path fill="#FF3A44" d="M3.6 22.2 13.4 12l3.4 3.4L5.2 22c-.6.34-1.2.4-1.6.2z" />
          <path fill="#00F076" d="M3.6 1.8c.4-.2 1-.14 1.6.2l11.6 6.6-3.4 3.4L3.6 1.8z" />
        </svg>
        <span className="flex flex-col items-start leading-none">
          <span className="text-[10px] uppercase opacity-80">Get it on</span>
          <span className={`${small ? 'text-sm' : 'text-base'} font-semibold`}>Google Play</span>
        </span>
      </a>
    </div>
  );
}
