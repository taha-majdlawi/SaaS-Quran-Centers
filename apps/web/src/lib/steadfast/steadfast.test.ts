import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicationEmail, approvedEmail } from './email';

test("the owner's email shows what the applicant typed as text, never as markup", () => {
  const e = applicationEmail({
    to: 'owner@example.com',
    orgName: 'مركز <img src=x onerror=alert(1)>\nBcc: x@y.z',
    area: 'خان يونس',
    address: 'شارع "النصر" & غيره',
    phone: '+970 59 000 0000',
    students: '120',
    teachers: '9',
    note: '<a href="https://evil.example">اضغط</a>',
    link: 'https://admin.bustan-alquran.com/steadfast',
  });
  assert.ok(!e.html.includes('<img'));
  assert.ok(!e.html.includes('<a href="https://evil.example"'));
  assert.ok(e.html.includes('&lt;img'));
  assert.ok(!e.subject.includes('\n'));
  assert.match(e.text, /الجوال: \+970 59 000 0000/);
});

test("the center's email says until when it is free and what comes after", () => {
  const e = approvedEmail({
    to: 'admin@example.com',
    orgName: 'مركز <b>النور</b>',
    until: '26 فبراير 2027',
    fee: '$7',
    students: 500,
    teachers: 25,
    link: 'https://noor.example.com/billing',
  });
  assert.ok(e.html.includes('مجانًا حتى 26 فبراير 2027'));
  assert.ok(e.html.includes('$7 شهريًا') && e.html.includes('500 طالب'));
  assert.ok(e.html.includes('مركز &lt;b&gt;النور&lt;/b&gt;') && !e.html.includes('<b>النور</b>'));
  assert.ok(e.html.includes('href="https://noor.example.com/billing"'));
  assert.match(e.text, /26 فبراير 2027/);
});
