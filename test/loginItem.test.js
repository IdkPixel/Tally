'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loginItem } = require('../src/core/loginItem');

test('starts the exe the user keeps, not the temporary copy it unpacks to', () => {
  const env = { PORTABLE_EXECUTABLE_FILE: 'D:\\Apps\\Tally.exe' };
  assert.deepEqual(loginItem(true, env), { openAtLogin: true, args: ['--hidden'], path: 'D:\\Apps\\Tally.exe' });
  assert.deepEqual(loginItem(false, env), { openAtLogin: false, args: ['--hidden'], path: 'D:\\Apps\\Tally.exe' });
});

test('uses the running program when it was not started from the single exe', () => {
  assert.deepEqual(loginItem(true, {}), { openAtLogin: true, args: ['--hidden'] });
});
