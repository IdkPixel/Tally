'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const sharing = require('../src/core/sharing');
const { tmpDir, write, line } = require('./helpers');

function setup() {
  const root = tmpDir('share');
  const hub = path.join(root, 'hub');
  const acc = path.join(root, 'acc');
  write(path.join(hub, 'projects', 'D--Work', 's1.jsonl'), line({ id: 'a' }));
  write(path.join(acc, 'projects', 'D--Work', 's2.jsonl'), line({ id: 'b' }));
  write(path.join(acc, 'projects', 'D--Other', 's3.jsonl'), line({ id: 'c' }));
  return { root, hub, acc };
}

test('enable merges an account into the hub and links its chat folders', () => {
  const { hub, acc } = setup();
  assert.equal(sharing.status(acc, hub).shared, false);
  const st = sharing.enable(acc, hub);
  assert.equal(st.moved, 2);
  assert.equal(sharing.status(acc, hub).shared, true);
  assert.deepEqual(fs.readdirSync(path.join(hub, 'projects')).sort(), ['D--Other', 'D--Work']);
  assert.deepEqual(fs.readdirSync(path.join(acc, 'projects', 'D--Work')).sort(), ['s1.jsonl', 's2.jsonl']);
  assert.equal(sharing.real(path.join(acc, 'projects')), sharing.real(path.join(hub, 'projects')));
});

test('enable is idempotent and writes through the link land in the hub', () => {
  const { hub, acc } = setup();
  sharing.enable(acc, hub);
  assert.deepEqual(sharing.enable(acc, hub), { moved: 0, same: 0, conflicts: 0, backup: null });
  fs.writeFileSync(path.join(acc, 'projects', 'D--Work', 'new.jsonl'), 'x');
  assert.ok(fs.existsSync(path.join(hub, 'projects', 'D--Work', 'new.jsonl')));
});

test('clashing files keep the newer copy and back up the other', () => {
  const { hub, acc } = setup();
  const older = path.join(hub, 'projects', 'D--Work', 'dup.jsonl');
  write(older, 'old');
  fs.utimesSync(older, new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  write(path.join(acc, 'projects', 'D--Work', 'dup.jsonl'), 'newer content');
  const st = sharing.enable(acc, hub);
  assert.equal(st.conflicts, 1);
  assert.equal(fs.readFileSync(older, 'utf8'), 'newer content');
  assert.equal(fs.readFileSync(path.join(st.backup, 'projects', 'D--Work', 'dup.jsonl'), 'utf8'), 'old');
});

test('disable unlinks without touching the shared chats', () => {
  const { hub, acc } = setup();
  sharing.enable(acc, hub);
  sharing.disable(acc, hub);
  assert.equal(sharing.status(acc, hub).shared, false);
  assert.deepEqual(fs.readdirSync(path.join(acc, 'projects')), []);
  assert.equal(fs.readdirSync(path.join(hub, 'projects', 'D--Work')).length, 2);
});

test('refuses nested folders and treats the hub as already shared', () => {
  const { hub } = setup();
  assert.throws(() => sharing.enable(path.join(hub, 'sub'), hub), /nested/);
  assert.throws(() => sharing.enable(path.dirname(hub), hub), /nested/);
  assert.equal(sharing.status(hub, hub).hub, true);
});

test('clashing files of the same size but different content are backed up, not deleted', () => {
  const { hub, acc } = setup();
  const rel = path.join('projects', 'D--Work', 'memory', 'MEMORY.md');
  write(path.join(hub, rel), 'port 3000');
  write(path.join(acc, rel), 'port 8080');
  fs.utimesSync(path.join(hub, rel), new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  const st = sharing.enable(acc, hub);
  assert.equal(st.conflicts, 1);
  assert.equal(fs.readFileSync(path.join(hub, rel), 'utf8'), 'port 8080');
  assert.equal(fs.readFileSync(path.join(st.backup, rel), 'utf8'), 'port 3000');
});

test('identical files are merged without creating a backup', () => {
  const { hub, acc } = setup();
  const rel = path.join('projects', 'D--Work', 'same.jsonl');
  write(path.join(hub, rel), 'same content');
  write(path.join(acc, rel), 'same content');
  const st = sharing.enable(acc, hub);
  assert.equal(st.same, 1);
  assert.equal(st.backup, null);
  assert.equal(fs.readFileSync(path.join(hub, rel), 'utf8'), 'same content');
});
