'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { duration } = require('../src/core/duration');

test('time left is rounded to whole minutes without ever showing 60', () => {
  const min = 60 * 1000;
  assert.equal(duration(20 * 1000), '1m');
  assert.equal(duration(60 * min - 20000), '1h 0m');
  assert.equal(duration(120 * min - 20000), '2h 0m');
  assert.equal(duration(90 * min), '1h 30m');
  assert.equal(duration(24 * 60 * min - 20000), '1d 0h');
  assert.equal(duration(50 * 60 * min), '2d 2h');
});
