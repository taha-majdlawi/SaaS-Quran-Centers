import { getCloudflareContext } from '@opennextjs/cloudflare';
import { DEFAULT_LOCALE, LOCALE_COOKIE, dirOf, fromAcceptLanguage, isLocale, type Locale } from './i18n/config';

/**
 * Request-rate limits, counted by Cloudflare's Workers Rate Limiting bindings (wrangler.jsonc
 * "ratelimits"; docs/SECURITY_LOAD.md). They are cheap (no database call, no network round trip)
 * so a flood is turned away before it costs a sign-in, an email or a language-model reply.
 *
 *   auth   sign-in, sign-up, password reset / change, /api/auth/*: 20 per minute per visitor IP
 *          (an email-sending step weighs EMAIL_WEIGHT, so about 5 emails a minute)
 *   ai     the assistants and the site chat (Workers AI): 10 per minute per visitor IP
 *   pages  every page and form post (middleware): 300 per minute per visitor IP - only a flood hits it
 *
 * Counts are kept per Cloudflare location and are approximate: this stops floods, it is not an
 * exact quota. Wrong-password limits stay with lib/auth/throttle.ts (0105), which counts per
 * account across every location. When a binding is missing (`next dev`, CI) or the check fails,
 * the request goes on - a limiter must never lock everyone out.
 */
export type LimitName = 'auth' | 'ai' | 'pages';

/** The wrangler.jsonc binding each limit lives in. */
export const LIMIT_BINDINGS: Record<LimitName, string> = {
  auth: 'AUTH_RATE_LIMIT',
  ai: 'AI_RATE_LIMIT',
  pages: 'PAGE_RATE_LIMIT',
};

/** A step that sends an email counts as this many auth requests. */
export const EMAIL_WEIGHT = 4;

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/** The key a visitor is counted under: one count per limit and visitor IP. Null when the IP is unknown. */
export function limitKey(name: LimitName, ip: string): string | null {
  const clean = ip.trim().slice(0, 64);
  return clean ? `${name}:${clean}` : null;
}

/**
 * Whether this visitor has gone over the limit. `weight` counts the request more than once
 * (the binding takes one unit per call, so it is called that many times; weights stay small).
 */
export async function overLimit(name: LimitName, ip: string, weight = 1): Promise<boolean> {
  const key = limitKey(name, ip);
  if (!key) return false;
  try {
    const env = (await getCloudflareContext({ async: true })).env as unknown as Record<string, RateLimitBinding | undefined>;
    const binding = env[LIMIT_BINDINGS[name]];
    if (!binding) return false;
    for (let i = 0; i < Math.max(1, Math.floor(weight)); i++) {
      const { success } = await binding.limit({ key });
      if (!success) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** The visitor's IP as Cloudflare saw it ('' when unknown, e.g. locally). Same as lib/auth/throttle.ts. */
export function visitorIp(h: Headers): string {
  return (h.get('cf-connecting-ip') ?? h.get('x-real-ip') ?? '').trim().slice(0, 64);
}

/**
 * The "too many requests" message for routes that have no dictionary at hand (middleware, API).
 * Kept equal to t.common.tooManyRequests by rate-limit.test.ts.
 */
export const TOO_MANY_REQUESTS: Record<Locale, string> = {
  ar: 'طلبات كثيرة في وقت قصير. انتظر دقيقة ثم حاول مرة أخرى',
  en: 'Too many requests in a short time. Wait a minute and try again',
  fr: 'Trop de demandes en peu de temps. Patientez une minute puis réessayez',
  tr: 'Kısa sürede çok fazla istek. Bir dakika bekleyip tekrar deneyin',
};

/** The visitor's language: their saved choice, else their browser's, else Arabic. */
export function requestLocale(h: Headers): Locale {
  const saved = (h.get('cookie') ?? '')
    .split(';')
    .map((c) => c.trim().split('='))
    .find(([k]) => k === LOCALE_COOKIE)?.[1];
  if (isLocale(saved)) return saved;
  return fromAcceptLanguage(h.get('accept-language')) ?? DEFAULT_LOCALE;
}

const RETRY_AFTER = '60';

/** A 429 for an API route: JSON with the message in the visitor's language. */
export function tooManyJson(h: Headers, extra: Record<string, unknown> = {}): Response {
  const message = TOO_MANY_REQUESTS[requestLocale(h)];
  return Response.json({ ok: false, error: message, message, code: 'too_many', ...extra }, { status: 429, headers: { 'Retry-After': RETRY_AFTER } });
}

/** A 429 for a page: a small page in the visitor's language (no app code runs for it). */
export function tooManyPage(h: Headers): Response {
  const locale = requestLocale(h);
  const message = TOO_MANY_REQUESTS[locale];
  const html = `<!doctype html><html lang="${locale}" dir="${dirOf(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>429</title></head><body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;background:#f7faf7;color:#1f2937"><p style="max-width:28rem;padding:1.5rem;text-align:center;border:1px solid #e5e7eb;border-radius:.75rem;background:#fff">${message}</p></body></html>`;
  return new Response(html, {
    status: 429,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': RETRY_AFTER, 'Cache-Control': 'no-store' },
  });
}
