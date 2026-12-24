'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { listSessions, exportText } = require('../src/core/sessions');
const { Store } = require('../src/core/store');
const { tmpDir, write, line } = require('./helpers');

const encode = (p) => path.resolve(p).replace(/[^a-zA-Z0-9]/g, '-');
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (o) => JSON.stringify(o) + '\n';

function setup() {
  const root = tmpDir('sess');
  const work = path.join(root, 'work');
  fs.mkdirSync(work);
  const main = { id: 'main', configDir: path.join(root, 'main') };
  const second = { id: 'second', configDir: path.join(root, 'second') };
  fs.mkdirSync(second.configDir);
  const chat = (n, text, { folder = work, age = 0, acc = main } = {}) => {
    const file = path.join(acc.configDir, 'projects', encode(folder), uuid(n) + '.jsonl');
    write(file, text);
    const at = new Date(Date.now() - age);
    fs.utimesSync(file, at, at);
    return file;
  };
  return { root, work, main, second, chat };
}

test('lists chats newest first with their folder and title', () => {
  const { work, main, chat } = setup();
  chat(1, line({ id: 'a', cwd: work }) + row({ type: 'ai-title', aiTitle: 'Old title' }) + row({ type: 'ai-title', aiTitle: 'Fix the login' }), { age: 60000 });
  chat(2, line({ id: 'b', cwd: work }) + row({ type: 'custom-title', customTitle: 'Launcher' }) + row({ type: 'ai-title', aiTitle: 'Something else' }));
  const list = listSessions([main]);
  assert.deepEqual(list.map((s) => [s.id, s.title]), [[uuid(2), 'Launcher'], [uuid(1), 'Fix the login']]);
  assert.equal(list[0].folder, work);
  assert.equal(list[0].folderExists, true);
  assert.ok(list[0].size > 0);
  assert.equal(list[0].open, null);
});

test('uses the folder the chat belongs to, even if it moved to another one', () => {
  const { root, work, main, chat } = setup();
  chat(1, line({ id: 'a', cwd: path.join(root, 'elsewhere') }) + line({ id: 'b', cwd: work }));
  assert.equal(listSessions([main])[0].folder, work);
});

test('leaves out automated runs, subagent files and empty chats', () => {
  const { work, main, chat } = setup();
  chat(1, row({ type: 'user', entrypoint: 'sdk-cli', cwd: work }));
  chat(2, '');
  write(path.join(main.configDir, 'projects', encode(work), 'agent-abc.jsonl'), line({ id: 'c', cwd: work }));
  assert.deepEqual(listSessions([main]), []);
});

test('reads only the ends of a large chat', () => {
  const { work, main, chat } = setup();
  const filler = row({ type: 'progress', text: 'x'.repeat(1000) }).repeat(3000);
  chat(1, line({ id: 'a', cwd: work }) + filler + row({ type: 'custom-title', customTitle: 'Big one' }));
  const [s] = listSessions([main]);
  assert.equal(s.title, 'Big one');
  assert.equal(s.folder, work);
});

test('accounts with shared history can all continue a chat, and it is listed once', () => {
  const { work, main, second, chat } = setup();
  chat(1, line({ id: 'a', cwd: work }));
  fs.symlinkSync(path.join(main.configDir, 'projects'), path.join(second.configDir, 'projects'), 'junction');
  const list = listSessions([main, second]);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].accountIds, ['main', 'second']);
});

test('separate histories keep their chats to their own account', () => {
  const { work, main, second, chat } = setup();
  chat(1, line({ id: 'a', cwd: work }));
  chat(2, line({ id: 'b', cwd: work }), { acc: second });
  assert.deepEqual(listSessions([main, second]).map((s) => s.accountIds.join()).sort(), ['main', 'second']);
});

test('says which chats are open and in which account', () => {
  const { work, main, second, chat } = setup();
  chat(1, line({ id: 'a', cwd: work }));
  chat(2, line({ id: 'b', cwd: work }), { age: 1000 });
  fs.symlinkSync(path.join(main.configDir, 'projects'), path.join(second.configDir, 'projects'), 'junction');
  write(path.join(second.configDir, 'sessions', '1.json'), JSON.stringify({ pid: process.pid, sessionId: uuid(1), status: 'busy' }));
  write(path.join(main.configDir, 'sessions', '2.json'), JSON.stringify({ pid: 2 ** 30, sessionId: uuid(2), status: 'idle' })); // closed long ago
  write(path.join(main.configDir, 'sessions', '3.json'), 'broken');
  const [a, b] = listSessions([main, second]);
  assert.deepEqual(a.open, { accountId: 'second', status: 'busy' });
  assert.equal(b.open, null);
});

test('a chat can be given a name, which is kept, and cleared again', (t) => {
  const dir = tmpDir('names');
  const s1 = new Store(dir);
  t.after(() => clearTimeout(s1.saveTimer));
  s1.renameSession(uuid(1), '  Oracle  ');
  s1.renameSession('__proto__', 'x');
  s1.flush();
  const s2 = new Store(dir);
  assert.deepEqual(s2.sessionNames, { [uuid(1)]: 'Oracle' });
  s2.renameSession(uuid(1), '');
  t.after(() => clearTimeout(s2.saveTimer));
  assert.deepEqual(s2.sessionNames, {});
});

test('exports name, folder and command, the chats named in Tally first', () => {
  const text = exportText([
    { id: uuid(1), name: null, title: 'Fix the\nlogin', folder: 'D:\\Shop', folderExists: true },
    { id: uuid(2), name: 'Launcher', title: 'Other', folder: 'D:\\Launcher', folderExists: true },
    { id: uuid(3), name: null, title: null, folder: 'D:\\Old', folderExists: false },
  ]);
  assert.equal(text, [
    'Launcher', 'D:\\Launcher', `claude --resume ${uuid(2)}`, '',
    'Fix the login', 'D:\\Shop', `claude --resume ${uuid(1)}`, '',
    'Untitled', 'D:\\Old (folder not found)', `claude --resume ${uuid(3)}`, '',
  ].join('\r\n'));
});
