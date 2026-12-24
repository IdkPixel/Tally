'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// format.js is a plain browser script, so it is evaluated instead of required.
const file = path.join(__dirname, '..', 'src', 'renderer', 'format.js');
const Fmt = vm.runInNewContext(fs.readFileSync(file, 'utf8') + '\nFmt;');

test('the age on screen ignores accounts that cannot be checked', () => {
  const at = (status, fetchedAt) => ({ status, usage: { fetchedAt } });
  assert.equal(Fmt.oldestData([at('ok', 500), at('error', 400), at('signed_out', 1), at('expired', 2), { status: 'loading' }]), 400);
  assert.equal(Fmt.oldestData([at('signed_out', 1)]), 0);
});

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
