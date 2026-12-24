'use strict';
process.env.TZ = 'America/New_York'; // clocks went forward on 2026-03-08, a day of 23 hours
const test = require('node:test');
const assert = require('node:assert/strict');
const { LocalUsage } = require('../src/core/localUsage');

test('no day is missing in the chart after the clocks change', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-10T16:00:00Z') });
  const days = new LocalUsage('nowhere').stats().days.map((d) => d.date);
  assert.deepEqual(days, ['2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']);
});
