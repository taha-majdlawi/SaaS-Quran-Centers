import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HANDOFF_MARK, cleanVisitorText, wantsPerson, isVisitorKey, linkParts, ownerIsTalking, readModelReply, toModelHistory, type StoredMessage } from './chat-core';
import { knowledgeText, plansText, publicSystemPrompt } from './knowledge';

const msg = (id: number, role: StoredMessage['role'], body: string, at = '2026-12-04T10:00:00Z'): StoredMessage => ({ id, role, body, created_at: at });

test('visitor text is cleaned and bounded', () => {
  assert.equal(cleanVisitorText('  مرحبا\u0007  '), 'مرحبا');
  assert.equal(cleanVisitorText('a\r\n\r\n\r\n\r\nb'), 'a\n\nb');
  assert.equal(cleanVisitorText('   '), null);
  assert.equal(cleanVisitorText(42), null);
  assert.equal(cleanVisitorText('x'.repeat(1001)), null);
});

test('only well-formed visitor keys are accepted', () => {
  assert.ok(isVisitorKey('abcDEF0123456789_-abcdefgh'));
  assert.ok(!isVisitorKey('short'));
  assert.ok(!isVisitorKey("abc'; drop table--abcdefghijkl"));
});

test('history starts with the visitor, merges turns, keeps the owner answers and drops notes', () => {
  const h = toModelHistory([
    msg(1, 'assistant', 'أهلًا'),
    msg(2, 'user', 'كم السعر؟'),
    msg(3, 'note', 'سرّي'),
    msg(4, 'assistant', 'الخطط...'),
    msg(5, 'agent', 'معك طه من الفريق'),
    msg(6, 'user', 'شكرًا'),
  ]);
  assert.deepEqual(h, [
    { role: 'user', content: 'كم السعر؟' },
    { role: 'assistant', content: 'الخطط...\n\nمعك طه من الفريق' },
    { role: 'user', content: 'شكرًا' },
  ]);
  assert.ok(!JSON.stringify(h).includes('سرّي'));
});

test('history is capped and still starts with the visitor', () => {
  const many = Array.from({ length: 30 }, (_, i) => msg(i, i % 2 ? 'assistant' : 'user', `m${i}`));
  const h = toModelHistory(many, 5);
  assert.ok(h.length <= 5);
  assert.equal(h[0].role, 'user');
});

test('the AI stays quiet for 30 minutes after the owner answers by hand', () => {
  const at = '2026-12-04T10:00:00Z';
  const list = [msg(1, 'user', 'سؤال', at), msg(2, 'agent', 'جواب', at)];
  assert.equal(ownerIsTalking(list, Date.parse(at) + 10 * 60_000), true);
  assert.equal(ownerIsTalking(list, Date.parse(at) + 31 * 60_000), false);
  assert.equal(ownerIsTalking([msg(1, 'user', 'x')]), false);
});

test('the hand-over marker and printed reasoning are removed', () => {
  assert.deepEqual(readModelReply(`سيتابع معك الفريق.\n${HANDOFF_MARK}`), { text: 'سيتابع معك الفريق.', handoff: true });
  assert.deepEqual(readModelReply('<think>hmm</think>\nأهلًا'), { text: 'أهلًا', handoff: false });
});

test('links are split out without HTML', () => {
  const parts = linkParts('سجّل هنا: https://bustan-alquran.com/signup. شكرًا');
  assert.deepEqual(parts, [
    { text: 'سجّل هنا: ' },
    { text: 'https://bustan-alquran.com/signup', href: 'https://bustan-alquran.com/signup' },
    { text: '. شكرًا' },
  ]);
  assert.deepEqual(linkParts('<script>'), [{ text: '<script>' }]);
});

test('plans come from the live list and the prompt carries the rules and the Gaza offer', () => {
  const text = plansText([
    { code: 'seed', name: 'بذرة', price_cents: 0, yearly_price_cents: null, currency: 'USD', max_students: 30, max_teachers: 2 },
    { code: 'tree', name: 'شجرة', price_cents: 2500, yearly_price_cents: 25000, currency: 'USD', max_students: 300, max_teachers: 25 },
  ]);
  assert.match(text, /بذرة: مجانية - حتى 30 طالب/);
  assert.match(text, /\$25 شهريًا أو \$250 سنويًا/);
  const p = publicSystemPrompt([], 'web');
  assert.match(p, /قطاع غزة/);
  assert.ok(p.includes(HANDOFF_MARK));
  assert.match(p, /ليس لديك أي وصول لبيانات أي مركز/);
});

test('a plain request for a person is caught without the model', () => {
  assert.ok(wantsPerson('أريد أن أكلم أحدًا من الإدارة'));
  assert.ok(wantsPerson('بدي اتواصل مع موظف'));
  assert.ok(wantsPerson('Can I talk to a real person?'));
  assert.ok(!wantsPerson('كم سعر الاشتراك؟'));
  assert.ok(!wantsPerson('هل يوجد تطبيق للجوال؟'));
});

test("the owner's sections replace the built-in facts, and prices stay live", () => {
  const plans = [{ code: 'seed', name: 'بذرة', price_cents: 0, yearly_price_cents: null, currency: 'USD', max_students: 30, max_teachers: 2 }];
  const k = knowledgeText(plans, '## عرض رمضان' + String.fromCharCode(10) + 'خصم 20%');
  assert.match(k, /عرض رمضان/);
  assert.match(k, /بذرة: مجانية/);
  assert.doesNotMatch(k, /خطة تعزيز الصمود لمراكز قطاع غزة/); // the built-in text is not mixed in
  assert.match(knowledgeText(plans, null), /خطة تعزيز الصمود لمراكز قطاع غزة/); // nothing kept yet: built-in
  assert.match(knowledgeText(plans, '  '), /خطة تعزيز الصمود لمراكز قطاع غزة/);
});
