'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// format.js is a plain browser script, so it is evaluated instead of required.
const file = path.join(__dirname, '..', 'src', 'renderer', 'format.js');
const Fmt = vm.runInNewContext(fs.readFileSync(file, 'utf8') + '\nFmt;');

test('hides the name in an email and keeps the @ and the domain', () => {
  assert.equal(Fmt.maskEmail('someone@gmail.com'), '••••••@gmail.com');
  assert.equal(Fmt.maskEmail('first.last+tag@mail.example.co'), '••••••@mail.example.co');
  assert.equal(Fmt.maskEmail('a@gmail.com'), '••••••@gmail.com', 'the dots do not give away the length');
});

test('hides emails inside other text and leaves the rest alone', () => {
  assert.equal(Fmt.maskEmail("someone@gmail.com's Organization"), "••••••@gmail.com's Organization");
  assert.equal(Fmt.maskEmail('Acme Inc'), 'Acme Inc');
  assert.equal(Fmt.maskEmail('D:\\Users\\me\\.claude'), 'D:\\Users\\me\\.claude');
  assert.equal(Fmt.maskEmail(null), '');
});

test('what is left ignores windows that already reset', () => {
  const at = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();
  assert.equal(Fmt.headroom({ session: { percent: 30, resetsAt: at(1) }, weekly: { percent: 60, resetsAt: at(50) } }), 40);
  assert.equal(Fmt.headroom({ session: { percent: 90, resetsAt: at(-1) }, weekly: { percent: 60, resetsAt: at(50) } }), 40);
  assert.equal(Fmt.headroom({ session: { percent: 3, resetsAt: at(-200) }, weekly: { percent: 1, resetsAt: at(-50) } }), null);
  assert.equal(Fmt.headroom({ session: { percent: 0, resetsAt: null }, weekly: null }), 100);
  assert.equal(Fmt.headroom(null), null);
});

test('accounts to continue with: most left first, the ones that need a sign-in last', () => {
  const acc = (id, status, percent) => ({ id, status, usage: percent == null ? null : { session: { percent, resetsAt: null } } });
  const list = [acc('out', 'signed_out', 3), acc('expired', 'expired', 1), acc('busy', 'ok', 80), acc('new', 'loading'), acc('free', 'ok', 10)];
  assert.equal(Fmt.byHeadroom(list).map((a) => a.id).join(), 'free,busy,new,expired,out');
});

test('copies of a chat are listed right after it, at the place of the newest one', () => {
  const s = (id, copyOf) => ({ id, copyOf: copyOf || null });
  const list = [s('copy2', 'copy1'), s('x'), s('copy1', 'orig'), s('lost', 'gone'), s('orig'), s('loopA', 'loopB'), s('loopB', 'loopA')];
  const order = Fmt.withCopies(list).map((r) => (r.isCopy ? '-' : '') + r.id).join();
  assert.equal(order, 'orig,-copy2,-copy1,x,lost,loopA,loopB');
});
