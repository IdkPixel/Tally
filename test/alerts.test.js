'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Store } = require('../src/core/store');
const { AccountMonitor } = require('../src/core/monitor');
const { watchAlerts } = require('../src/core/alerts');
const { tmpDir } = require('./helpers');

const resetsAt = new Date(Date.now() + 3600 * 1000).toISOString();
const usage = (percent, reset = resetsAt) => ({ fetchedAt: Date.now(), limits: [{ kind: 'session', label: 'Session', percent, resetsAt: reset }] });

// A monitor as it is right after opening Tally, with the limits saved last time.
function setup(t, saved) {
  const store = new Store(tmpDir('alerts'));
  t.after(() => clearTimeout(store.saveTimer));
  const account = store.add({ configDir: tmpDir('alerts-cfg') });
  if (saved) store.setCache(account.id, { usage: saved });
  const monitor = new AccountMonitor(account, store);
  const shown = [];
  watchAlerts(monitor, { warnAt: () => 80, seen: new Map(), notify: (l, level) => shown.push([l.percent, level]) });
  return { monitor, shown };
}

test('the first check after reopening alerts if a limit was passed since the saved data', (t) => {
  const { monitor, shown } = setup(t, usage(70));
  monitor.emit('usage', usage(96));
  assert.deepEqual(shown, [[96, 95]]);
});

test('a level that was already passed in the saved data does not alert again', (t) => {
  const { monitor, shown } = setup(t, usage(85));
  monitor.emit('usage', usage(86));
  assert.deepEqual(shown, []);
  monitor.emit('usage', usage(100));
  assert.deepEqual(shown, [[100, 100]]);
});

test('an account without saved data starts silently', (t) => {
  const { monitor, shown } = setup(t);
  monitor.emit('usage', usage(90));
  assert.deepEqual(shown, []);
  monitor.emit('usage', usage(97));
  assert.deepEqual(shown, [[97, 95]]);
});

test('two model limits that pass the level together both alert', (t) => {
  const { monitor, shown } = setup(t, usage(10));
  const model = (label, percent) => ({ kind: 'weekly_scoped', label, percent, resetsAt });
  monitor.emit('usage', { limits: [model('Weekly · Opus', 85), model('Weekly · Sonnet', 88)] });
  assert.deepEqual(shown, [[85, 80], [88, 80]]);
});
