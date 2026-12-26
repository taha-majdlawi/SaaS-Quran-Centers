// npm test --workspace apps/web - request-rate limits (lib/rate-limit.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LIMIT_BINDINGS, TOO_MANY_REQUESTS, limitKey, overLimit, requestLocale, tooManyJson, tooManyPage } from './rate-limit';
import { ar } from './i18n/dictionaries/ar';
import { en } from './i18n/dictionaries/en';
import { fr } from './i18n/dictionaries/fr';
import { tr } from './i18n/dictionaries/tr';

test('a visitor is counted per limit and IP; an unknown IP is not counted', () => {
  assert.equal(limitKey('auth', ' 203.0.113.9 '), 'auth:203.0.113.9');
  assert.equal(limitKey('ai', '203.0.113.9'), 'ai:203.0.113.9');
  assert.equal(limitKey('pages', ''), null);
});

test('without the Cloudflare bindings (next dev, CI) nobody is limited', async () => {
  assert.equal(await overLimit('auth', '203.0.113.9'), false);
  assert.equal(await overLimit('email', '203.0.113.9'), false);
});

test('every limit has its binding in wrangler.jsonc', () => {
  const wrangler = readFileSync(fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)), 'utf8');
  for (const name of Object.values(LIMIT_BINDINGS)) assert.ok(wrangler.includes(`"name": "${name}"`), name);
  // each counts on its own: two bindings with one namespace_id would share a count
  const ids = [...wrangler.matchAll(/"namespace_id": "(\d+)"/g)].map((m) => m[1]);
  assert.equal(ids.length, Object.keys(LIMIT_BINDINGS).length);
  assert.equal(new Set(ids).size, ids.length);
});

test('a full center on one connection can sign in within the same minute', () => {
  const wrangler = readFileSync(fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url)), 'utf8');
  const limit = (name: string) => Number(new RegExp(`"${name}".*"limit": (\\d+)`).exec(wrangler)?.[1]);
  assert.ok(limit('AUTH_RATE_LIMIT') >= 100);
  assert.ok(limit('PAGE_RATE_LIMIT') >= limit('AUTH_RATE_LIMIT') * 5);
});

test('the message matches the dictionaries in every language', () => {
  assert.equal(TOO_MANY_REQUESTS.ar, ar.common.tooManyRequests);
  assert.equal(TOO_MANY_REQUESTS.en, en.common.tooManyRequests);
  assert.equal(TOO_MANY_REQUESTS.fr, fr.common.tooManyRequests);
  assert.equal(TOO_MANY_REQUESTS.tr, tr.common.tooManyRequests);
});

test('the language: saved choice, then the browser, then Arabic', () => {
  assert.equal(requestLocale(new Headers({ cookie: 'a=1; lang=fr', 'accept-language': 'en' })), 'fr');
  assert.equal(requestLocale(new Headers({ 'accept-language': 'en-US,en;q=0.9' })), 'en');
  assert.equal(requestLocale(new Headers()), 'ar');
});

test('429 answers say so in the visitor language and when to retry', async () => {
  const json = tooManyJson(new Headers({ 'accept-language': 'en' }));
  assert.equal(json.status, 429);
  assert.equal(json.headers.get('retry-after'), '60');
  assert.equal((await json.json()).error, TOO_MANY_REQUESTS.en);

  const page = tooManyPage(new Headers());
  assert.equal(page.status, 429);
  const html = await page.text();
  assert.ok(html.includes('dir="rtl"') && html.includes(TOO_MANY_REQUESTS.ar));
});
