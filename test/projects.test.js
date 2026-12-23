'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { listProjects, folderInfo } = require('../src/core/projects');
const { tmpDir, write, line } = require('./helpers');

const encode = (p) => path.resolve(p).replace(/[^a-zA-Z0-9]/g, '-');

test('lists used folders from transcript cwd, newest first, skipping missing ones', () => {
  const root = tmpDir('proj');
  const cfg = path.join(root, 'cfg');
  const a = path.join(root, 'work-a');
  const b = path.join(root, 'work-b');
  fs.mkdirSync(a);
  fs.mkdirSync(b);
  const fa = path.join(cfg, 'projects', encode(a), 's1.jsonl');
  const fb = path.join(cfg, 'projects', encode(b), 's2.jsonl');
  write(fa, line({ id: 'a', cwd: a }));
  write(fb, line({ id: 'b', cwd: b }) );
  write(path.join(cfg, 'projects', encode(b), 's3.jsonl'), line({ id: 'c', cwd: b }));
  write(path.join(cfg, 'projects', 'gone', 's.jsonl'), line({ id: 'g', cwd: path.join(root, 'deleted') }));
  fs.utimesSync(fa, new Date(Date.now() - 60000), new Date(Date.now() - 60000));

  const list = listProjects(cfg, false);
  assert.deepEqual(list.map((p) => p.path), [b, a]);
  assert.equal(list[0].sessions, 2);
});

test('includes folders known from .claude.json and reports folder info', () => {
  const root = tmpDir('proj2');
  const cfg = path.join(root, 'cfg');
  const known = path.join(root, 'known');
  fs.mkdirSync(known);
  write(path.join(cfg, '.claude.json'), JSON.stringify({ projects: { [known.replace(/\\/g, '/')]: {} } }));
  const list = listProjects(cfg, false);
  assert.equal(list.length, 1);
  assert.equal(list[0].sessions, 0);
  const info = folderInfo(cfg, known);
  assert.equal(info.exists, true);
  assert.equal(info.sessions, 0);
});
