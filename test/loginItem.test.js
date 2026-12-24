'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loginItem, needsRegistering } = require('../src/core/loginItem');

test('starts the exe the user keeps, not the temporary copy it unpacks to', () => {
  const env = { PORTABLE_EXECUTABLE_FILE: 'D:\\Apps\\Tally.exe' };
  assert.deepEqual(loginItem(true, env), { openAtLogin: true, args: ['--hidden'], path: 'D:\\Apps\\Tally.exe' });
  assert.deepEqual(loginItem(false, env), { openAtLogin: false, args: ['--hidden'], path: 'D:\\Apps\\Tally.exe' });
});

test('uses the running program when it was not started from the single exe', () => {
  assert.deepEqual(loginItem(true, {}), { openAtLogin: true, args: ['--hidden'] });
});

test('registers again only after the exe was moved, so turning it off in Windows is respected', () => {
  assert.equal(needsRegistering({ launchItems: [] }), true);
  assert.equal(needsRegistering({ launchItems: [{ name: 'Tally', enabled: false }] }), false);
  assert.equal(needsRegistering({ launchItems: [{ name: 'Tally', enabled: true }] }), false);
  assert.equal(needsRegistering({}), true);
});
