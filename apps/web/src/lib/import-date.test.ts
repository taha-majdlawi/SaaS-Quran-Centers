import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isoDate } from './import-date';

test('birth dates from a sheet become yyyy-mm-dd', () => {
  assert.equal(isoDate('2014-03-05'), '2014-03-05');
  assert.equal(isoDate('2014/3/5'), '2014-03-05');
  assert.equal(isoDate('5/3/2014'), '2014-03-05');
  assert.equal(isoDate('05-03-2014'), '2014-03-05');
  assert.equal(isoDate(' 31.12.2013 '), '2013-12-31');
});

test('impossible or unknown dates are left for the check to refuse', () => {
  assert.equal(isoDate('31/2/2014'), '31/2/2014');
  assert.equal(isoDate('2014-13-01'), '2014-13-01');
  assert.equal(isoDate('March 2014'), 'March 2014');
  assert.equal(isoDate(''), '');
});
