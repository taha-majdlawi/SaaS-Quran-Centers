// npm test --workspace apps/web - a new account's password is never put in an address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountCreated, accountFailed } from './new-account';
import { fmt } from '../i18n/config';
import { staffAr } from '../i18n/dictionaries/staff.ar';
import { staffEn } from '../i18n/dictionaries/staff.en';
import { staffFr } from '../i18n/dictionaries/staff.fr';
import { staffTr } from '../i18n/dictionaries/staff.tr';

test('each failure counts, so the form starts afresh', () => {
  const first = accountFailed(null, 'a');
  assert.deepEqual(first, { error: 'a', attempt: 1 });
  assert.deepEqual(accountFailed(first, 'b'), { error: 'b', attempt: 2 });
});

test('the guardian line shows the center code, the login and the password in every language', () => {
  const state = accountCreated('g-1', 'pw{login}$&');
  assert.ok(state && 'created' in state);
  for (const S of [staffAr, staffEn, staffFr, staffTr]) {
    // the page fills in the center code, the form the rest
    const line = fmt(fmt(S.students.guardianCreated, { code: 'demo' }), state.created);
    for (const part of ['demo', 'g-1', 'pw{login}$&']) assert.ok(line.includes(part), line);
  }
});

test('no source file builds an address with a password in it', () => {
  // ?createdPassword=${...}, &pw=..., and the like
  const inQuery = /[?&]\w*(password|passwd|pwd|pw)=/i;
  const src = join(__dirname, '../..');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f));
  assert.ok(files.length > 100);
  assert.deepEqual(files.filter((f) => inQuery.test(readFileSync(join(src, f), 'utf8'))), []);
});
