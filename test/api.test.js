'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { detectPlan, normalizeUsage, readCredentials, fetchUsage } = require('../src/core/api');
const { tmpDir, write } = require('./helpers');

test('detectPlan recognises Pro, Max tiers, Team seats and falls back to credentials', () => {
  assert.equal(detectPlan({ organization: { organization_type: 'claude_pro' } }).name, 'Pro');
  assert.equal(detectPlan({ organization: { organization_type: 'claude_max', rate_limit_tier: 'default_claude_max_20x' } }).name, 'Max 20x');
  assert.equal(detectPlan({ organization: { organization_type: 'claude_max', rate_limit_tier: 'default_claude_max_5x' } }).name, 'Max 5x');
  assert.equal(detectPlan({ organization: { organization_type: 'claude_team', seat_tier: 'premium' } }).name, 'Team · premium');
  assert.equal(detectPlan(null, { subscriptionType: 'max', rateLimitTier: 'default_claude_max_20x' }).name, 'Max 20x');
  assert.equal(detectPlan({ account: { has_claude_pro: true } }).key, 'pro');
});

test('normalizeUsage prefers the limits array and picks session and weekly', () => {
  const u = normalizeUsage({
    five_hour: { utilization: 38, utilization_precise: 37.8, resets_at: '2026-12-22T10:30:00+00:00' },
    seven_day: { utilization: 30, utilization_precise: 29.5, resets_at: '2026-12-28T18:00:00+00:00' },
    limits: [
      { kind: 'session', group: 'session', percent: 38, percent_precise: 37.8, resets_at: '2026-12-22T10:30:00+00:00', is_active: true },
      { kind: 'weekly_all', group: 'weekly', percent: 30, percent_precise: 29.5, resets_at: '2026-12-28T18:00:00+00:00' },
      { kind: 'weekly_opus', group: 'weekly', percent: 12, resets_at: '2026-12-28T18:00:00+00:00' },
    ],
  });
  assert.equal(u.session.percent, 37.8);
  assert.equal(u.session.label, 'Current session');
  assert.equal(u.weekly.percent, 29.5);
  assert.equal(u.limits.length, 3, 'classic fields must not duplicate the limits array');
  assert.equal(u.limits[2].label, 'Weekly · Opus');
});

test('normalizeUsage falls back to the classic fields and reads extra usage', () => {
  const u = normalizeUsage({
    five_hour: { utilization: 50, resets_at: 'x' },
    seven_day: { utilization: 10, resets_at: 'y' },
    seven_day_sonnet: { utilization: 4, resets_at: 'y' },
    extra_usage: { is_enabled: true, used_credits: 1250, monthly_limit: 5000, utilization: 25, currency: 'USD', decimal_places: 2 },
  });
  assert.equal(u.session.percent, 50);
  assert.equal(u.weekly.percent, 10);
  assert.ok(u.limits.find((l) => l.label === 'Weekly · Sonnet'));
  assert.deepEqual(u.extra, { used: 12.5, limit: 50, percent: 25, currency: 'USD' });
});

test('readCredentials returns the OAuth block or null', () => {
  const dir = tmpDir('creds');
  assert.equal(readCredentials(dir), null);
  write(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'a', refreshToken: 'r', expiresAt: 1 } }));
  assert.equal(readCredentials(dir).accessToken, 'a');
  write(path.join(dir, '.credentials.json'), '{not json');
  assert.equal(readCredentials(dir), null);
});

test('scoped limits are labelled with their model or surface', () => {
  const label = (scope) => normalizeUsage({ limits: [{ kind: 'weekly_scoped', group: 'weekly', percent: 5, scope }] }).limits[0].label;
  assert.equal(label({ model: { id: 'claude-fable-5', display_name: 'Fable' }, surface: null }), 'Weekly · Fable');
  assert.equal(label({ model: null, surface: { display_name: 'Cowork' } }), 'Weekly · Cowork');
  assert.equal(label({ model: 'Opus' }), 'Weekly · Opus');
  assert.equal(label('Sonnet'), 'Weekly · Sonnet');
  assert.equal(label({ model: { unknown: 1 } }), 'Weekly scoped', 'an unknown shape must not leak into the label');
});

function expiredAccount(prefix) {
  const dir = tmpDir(prefix);
  const file = path.join(dir, '.credentials.json');
  const save = (oauth) => write(file, JSON.stringify({ claudeAiOauth: oauth }));
  save({ accessToken: 'old', refreshToken: 'old-refresh', expiresAt: 1, subscriptionType: 'pro' });
  return { dir, file, save };
}

// Answers the token endpoint with renewed tokens and records the token used for usage calls.
function stubFetch(t, onRefresh) {
  const usedTokens = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (String(url).endsWith('/oauth/token')) {
      onRefresh();
      return new Response(JSON.stringify({ access_token: 'renewed', refresh_token: 'renewed-refresh', expires_in: 3600 }));
    }
    usedTokens.push(opts.headers.Authorization);
    return new Response('{}');
  });
  return usedTokens;
}

test('an expired token is renewed and written back', async (t) => {
  const { dir } = expiredAccount('renew');
  const usedTokens = stubFetch(t, () => {});
  await fetchUsage(dir, { allowRefresh: true });
  const saved = readCredentials(dir);
  assert.equal(saved.accessToken, 'renewed');
  assert.equal(saved.refreshToken, 'renewed-refresh');
  assert.equal(saved.subscriptionType, 'pro');
  assert.deepEqual(usedTokens, ['Bearer renewed']);
});

test('renewing never overwrites a sign-in that happened meanwhile', async (t) => {
  const { dir, save } = expiredAccount('relogin');
  const other = { accessToken: 'other', refreshToken: 'other-refresh', expiresAt: Date.now() + 3600 * 1000, subscriptionType: 'max' };
  const usedTokens = stubFetch(t, () => save(other));
  await fetchUsage(dir, { allowRefresh: true });
  assert.deepEqual(readCredentials(dir), other);
  assert.deepEqual(usedTokens, ['Bearer other']);
});

test('renewing never signs an account back in after a sign-out', async (t) => {
  const { dir, file } = expiredAccount('signout');
  stubFetch(t, () => write(file, '{}'));
  await assert.rejects(fetchUsage(dir, { allowRefresh: true }), { code: 'no_credentials' });
  assert.equal(readCredentials(dir), null);
});

test('a sign-in that was revoked before its token expired asks to log in again', async (t) => {
  const dir = tmpDir('revoked');
  write(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3600 * 1000 } }));
  t.mock.method(globalThis, 'fetch', async (url) => (String(url).includes('/oauth/token')
    ? new Response('{"error":"invalid_grant","error_description":"Refresh token not found or invalid"}', { status: 400 })
    : new Response('{"error":{"message":"Invalid bearer token"}}', { status: 401 })));
  await assert.rejects(fetchUsage(dir, { allowRefresh: true }), { status: 401, code: 'invalid_grant' });
});
