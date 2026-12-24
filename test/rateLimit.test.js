'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { Store, clampInterval } = require('../src/core/store');
const { AccountMonitor } = require('../src/core/monitor');
const { tmpDir, write } = require('./helpers');

test('accounts are checked at most every 5 minutes, also with an older saved setting', () => {
  assert.equal(clampInterval(30), 300);
  assert.equal(clampInterval(600), 600);
  assert.equal(clampInterval(9999), 900);
  assert.equal(clampInterval('nonsense'), 300);
  const userData = tmpDir('interval');
  assert.equal(new Store(userData).settings.interval, 300);
  write(path.join(userData, 'tally.json'), JSON.stringify({ settings: { interval: 30 } }));
  assert.equal(new Store(userData).settings.interval, 300);
});

function setup(t) {
  const configDir = tmpDir('limited');
  write(path.join(configDir, '.credentials.json'), JSON.stringify({
    claudeAiOauth: { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 24 * 3600 * 1000 },
  }));
  const store = new Store(tmpDir('limited-data'));
  const account = store.add({ configDir });
  const now = Date.now();
  t.after(() => clearTimeout(store.saveTimer));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now });
  const reply = { status: 429, headers: { 'retry-after': '1200' } };
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{"five_hour":{"utilization":10}}', reply));
  return { store, account, fetch, reply };
}

test('a restart and a manual refresh respect the wait the service asked for', async (t) => {
  const { store, account, fetch, reply } = setup(t);
  await new AccountMonitor(account, store).poll();
  const calls = fetch.mock.callCount();
  assert.ok(calls > 0);

  const restarted = new AccountMonitor(account, store);
  t.mock.timers.setTime(Date.now() + 1000 * 1000);
  await restarted.poll();
  await restarted.poll(true);
  assert.equal(fetch.mock.callCount(), calls, 'no request before the wait is over');
  assert.equal(restarted.status, 'error');

  reply.status = 200;
  t.mock.timers.setTime(Date.now() + 201 * 1000);
  await restarted.poll();
  assert.equal(restarted.status, 'ok');
  assert.equal(store.getCache(account.id).retryAt, 0);
});

test('waits longer after each refusal, also across restarts, up to 30 minutes', async (t) => {
  const { store, account, reply } = setup(t);
  reply.headers = { 'retry-after': '0' }; // what the service really sends: no useful hint
  const waits = [];
  for (let i = 0; i < 6; i++) {
    const monitor = new AccountMonitor(account, store); // Tally reopened every time
    await monitor.poll();
    const wait = store.getCache(account.id).retryAt - Date.now();
    waits.push(wait / 60000);
    assert.match(monitor.error, /Next try at \d+:\d\d/);
    t.mock.timers.setTime(Date.now() + wait);
  }
  assert.deepEqual(waits, [10, 20, 30, 30, 30, 30]);

  reply.status = 200;
  await new AccountMonitor(account, store).poll();
  assert.equal(store.getCache(account.id).backoff, 1);
});

test('reopening Tally does not ask again while the saved limits are recent', async (t) => {
  const { store, account, fetch, reply } = setup(t);
  reply.status = 200;
  await new AccountMonitor(account, store).poll();
  const calls = fetch.mock.callCount();

  const reopened = new AccountMonitor(account, store);
  reopened.resume();
  assert.equal(reopened.status, 'ok');
  assert.equal(reopened.lastPoll, reopened.usage.fetchedAt, 'new activity does not trigger an early check either');
  assert.equal(fetch.mock.callCount(), calls);

  t.mock.timers.tick(5 * 60 * 1000);
  assert.equal(reopened.polling, true, 'asks when the interval is over');
  clearTimeout(reopened.timer);
});

test('a refusal that arrives after the account was removed leaves no cache', async (t) => {
  const { store, account } = setup(t);
  const monitor = new AccountMonitor(account, store);
  const poll = monitor.poll();
  monitor.stop();
  store.remove(account.id);
  await poll;
  assert.deepEqual(store.getCache(account.id), {});
});

test('a refused profile request is not followed by a usage request', async (t) => {
  const { store, account, fetch, reply } = setup(t);
  reply.status = 200;
  const monitor = new AccountMonitor(account, store);
  await monitor.poll();
  const calls = fetch.mock.callCount();
  reply.status = 429;
  await monitor.poll(true);
  assert.equal(fetch.mock.callCount(), calls + 1);
  assert.ok(monitor.waitLeft() > 0);
  monitor.stop();
});
