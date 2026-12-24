'use strict';
// Lists saved Claude Code chats, so any of them can be continued with any account that
// shares its history, and tells which ones are open right now. Reads local files only.

const fs = require('fs');
const path = require('path');
const { encodeProjectPath, isDir } = require('./projects');
const { real } = require('./sharing');

const SESSION_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CHUNK = 256 * 1024; // chats can be hundreds of MB, so only the two ends are read
const cache = new Map(); // file -> { key, info }

function readEnds(file, size) {
  const fd = fs.openSync(file, 'r');
  try {
    const read = (from, length) => {
      const buf = Buffer.alloc(length);
      return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, length, from));
    };
    if (size <= 2 * CHUNK) return read(0, size);
    return read(0, CHUNK) + '\n' + read(size - CHUNK, CHUNK);
  } finally {
    fs.closeSync(fd);
  }
}

// Returns null for files that are not a conversation the user can continue.
function describe(file, size) {
  let folder = null;
  let custom = null;
  let auto = null;
  const projectDir = path.basename(path.dirname(file)).toLowerCase();
  for (const text of readEnds(file, size).split('\n')) {
    let m;
    try { m = JSON.parse(text); } catch { continue; } // cut in half, or not a record
    if (!m || typeof m !== 'object') continue;
    if (String(m.entrypoint || '').startsWith('sdk')) return null; // run by a program
    if (m.type === 'custom-title') custom = m.customTitle || custom;
    if (m.type === 'ai-title') auto = m.aiTitle || auto;
    // A chat can visit other folders; it can only be resumed from the one it is stored under.
    if (typeof m.cwd === 'string' && (!folder || encodeProjectPath(m.cwd).toLowerCase() === projectDir)) folder = m.cwd;
  }
  return folder ? { folder: path.resolve(folder), title: custom || auto || null } : null;
}

function isRunning(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// Claude Code keeps one small file per running session in <config>/sessions.
function openSessions(accounts) {
  const open = new Map();
  for (const acc of accounts) {
    const dir = path.join(acc.configDir, 'sessions');
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { /* none */ }
    for (const n of names) {
      try {
        const s = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
        if (s.sessionId && isRunning(s.pid)) open.set(s.sessionId, { accountId: acc.id, status: s.status || null });
      } catch { /* being written, or already gone */ }
    }
  }
  return open;
}

function listSessions(accounts) {
  const roots = new Map(); // real projects folder -> ids of the accounts that use it
  for (const acc of accounts) {
    const root = real(path.join(acc.configDir, 'projects'));
    if (!root) continue;
    if (!roots.has(root)) roots.set(root, []);
    roots.get(root).push(acc.id);
  }
  const open = openSessions(accounts);
  const seen = new Set();
  const out = [];
  for (const [root, accountIds] of roots) {
    let dirs = [];
    try { dirs = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { /* vanished */ }
    for (const d of dirs) {
      let names = [];
      try { names = fs.readdirSync(path.join(root, d.name)).filter((n) => n.endsWith('.jsonl')); } catch { /* vanished */ }
      for (const name of names) {
        const id = name.slice(0, -'.jsonl'.length);
        if (!SESSION_ID.test(id)) continue;
        const file = path.join(root, d.name, name);
        try {
          const st = fs.statSync(file);
          const key = st.size + '|' + st.mtimeMs;
          let hit = cache.get(file);
          if (!hit || hit.key !== key) {
            hit = { key, info: st.size ? describe(file, st.size) : null };
            cache.set(file, hit);
          }
          seen.add(file);
          if (!hit.info) continue;
          out.push({ id, ...hit.info, folderExists: isDir(hit.info.folder), size: st.size, lastUsed: st.mtimeMs, accountIds, open: open.get(id) || null });
        } catch { /* vanished */ }
      }
    }
  }
  for (const file of cache.keys()) if (!seen.has(file)) cache.delete(file);
  return out.sort((a, b) => b.lastUsed - a.lastUsed);
}

const resumeCommand = (id) => 'claude --resume ' + id;

// A plain list to keep outside Tally. The folder matters: a chat only resumes from its own.
function exportText(list) {
  const named = list.filter((s) => s.name);
  const rest = list.filter((s) => !s.name);
  return [...named, ...rest].map((s) => [
    String(s.name || s.title || 'Untitled').replace(/\s+/g, ' ').trim(),
    s.folder + (s.folderExists ? '' : ' (folder not found)'),
    resumeCommand(s.id),
    '',
  ].join('\r\n')).join('\r\n');
}

module.exports = { listSessions, resumeCommand, exportText };
