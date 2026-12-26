import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applicationEmail } from './email';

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
