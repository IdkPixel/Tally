'use strict';
// Incrementally reads Claude Code transcripts (<configDir>/projects/**/*.jsonl)
// to compute token activity per account. Only the last 8 days are kept in memory.

const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');

const KEEP_MS = 8 * 24 * 3600 * 1000;
const HOUR = 3600 * 1000;
const READ_SIZE = 8 * 1024 * 1024; // chats can be hundreds of MB, more than fits in one text

class LocalUsage {
  constructor(configDir) {
    this.configDir = configDir;
    this.root = path.join(configDir, 'projects');
    this.files = new Map(); // path -> { offset, partial, decoder }
    this.records = new Map(); // dedupe key -> record
    this.lastActivity = 0;
  }

  listFiles(dir, out, cutoff, depth = 0) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < 6) this.listFiles(p, out, cutoff, depth + 1);
      } else if (e.name.endsWith('.jsonl')) {
        try {
          const st = fs.statSync(p);
          if (st.mtimeMs >= cutoff) out.push({ p, size: st.size });
        } catch { /* file vanished */ }
      }
    }
  }

  // Async so a large first scan never blocks the UI; concurrent calls share one run.
  scan() {
    if (this.running) { this.again = true; return this.running; }
    this.running = this.scanOnce().then(async (changed) => {
      while (this.again) { this.again = false; changed = (await this.scanOnce()) || changed; }
      return changed;
    }).finally(() => { this.running = null; });
    return this.running;
  }

  async scanOnce() {
    const cutoff = Date.now() - KEEP_MS;
    const files = [];
    this.listFiles(this.root, files, cutoff);
    let changed = false;
    for (const { p, size } of files) {
      let st = this.files.get(p);
      if (!st || size < st.offset) st = { offset: 0, partial: '', decoder: new StringDecoder('utf8') };
      if (size > st.offset) changed = (await this.readChunk(p, st, size)) || changed;
      this.files.set(p, st);
    }
    for (const [k, r] of this.records) if (r.t < cutoff) this.records.delete(k);
    return changed;
  }

  async readChunk(p, st, size) {
    let fh;
    let changed = false;
    try {
      fh = await fs.promises.open(p, 'r');
      const buf = Buffer.alloc(Math.min(READ_SIZE, size - st.offset));
      while (st.offset < size) {
        const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, size - st.offset), st.offset);
        if (!bytesRead) break;
        st.offset += bytesRead;
        const lines = (st.partial + st.decoder.write(buf.subarray(0, bytesRead))).split('\n');
        st.partial = lines.pop();
        let sinceYield = 0;
        for (const line of lines) {
          if (this.ingest(line)) changed = true;
          sinceYield += line.length;
          if (sinceYield > 1e6) { sinceYield = 0; await new Promise((r) => setImmediate(r)); }
        }
      }
    } catch { /* the rest is read in the next scan */ } finally {
      if (fh) await fh.close().catch(() => {});
    }
    return changed;
  }

  ingest(line) {
    if (!line || line.indexOf('"usage"') === -1 || line.indexOf('"assistant"') === -1) return false;
    let o;
    try { o = JSON.parse(line); } catch { return false; }
    const m = o && o.message;
    if (!m || !m.usage || o.type !== 'assistant') return false;
    const t = Date.parse(o.timestamp);
    if (!t || t < Date.now() - KEEP_MS) return false;
    const u = m.usage;
    const key = (m.id || '') + ':' + (o.requestId || o.uuid || t);
    this.records.set(key, {
      t,
      model: m.model || 'unknown',
      input: u.input_tokens || 0,
      output: u.output_tokens || 0,
      cacheWrite: u.cache_creation_input_tokens || 0,
      cacheRead: u.cache_read_input_tokens || 0,
    });
    if (t > this.lastActivity) this.lastActivity = t;
    return true;
  }

  static empty() {
    return { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, total: 0, messages: 0 };
  }

  static add(acc, r) {
    acc.input += r.input;
    acc.output += r.output;
    acc.cacheWrite += r.cacheWrite;
    acc.cacheRead += r.cacheRead;
    acc.total += r.input + r.output + r.cacheWrite + r.cacheRead;
    acc.messages += 1;
  }

  // sessionStart / weekStart come from the API reset times when known.
  stats({ sessionStart, weekStart } = {}) {
    const now = Date.now();
    const sStart = sessionStart || now - 5 * HOUR;
    const wStart = weekStart || now - 7 * 24 * HOUR;
    const session = LocalUsage.empty();
    const week = LocalUsage.empty();
    const today = LocalUsage.empty();
    const models = {};
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);

    // 7 daily buckets ending today
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(startOfToday);
      d.setDate(d.getDate() - i); // not 24 hours each: days change length with daylight saving
      days.push({ date: localDate(d), start: d.getTime(), ...LocalUsage.empty() });
    }
    // 24 hourly buckets for the sparkline
    const hours = [];
    const hourNow = Math.floor(now / HOUR) * HOUR;
    for (let i = 23; i >= 0; i--) hours.push({ start: hourNow - i * HOUR, total: 0 });

    for (const r of this.records.values()) {
      if (r.t >= sStart) LocalUsage.add(session, r);
      if (r.t >= wStart) {
        LocalUsage.add(week, r);
        const name = modelFamily(r.model);
        models[name] = models[name] || LocalUsage.empty();
        LocalUsage.add(models[name], r);
      }
      if (r.t >= startOfToday.getTime()) LocalUsage.add(today, r);
      for (let i = days.length - 1; i >= 0; i--) {
        if (r.t >= days[i].start) { if (i < days.length) LocalUsage.add(days[i], r); break; }
      }
      const hi = Math.floor((r.t - hours[0].start) / HOUR);
      if (hi >= 0 && hi < 24) hours[hi].total += r.input + r.output + r.cacheWrite + r.cacheRead;
    }
    return {
      session,
      week,
      today,
      models,
      days: days.map(({ start, ...rest }) => rest),
      hours: hours.map((h) => h.total),
      lastActivity: this.lastActivity || null,
    };
  }
}

function localDate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function modelFamily(model) {
  const s = String(model).toLowerCase();
  if (s.includes('<synthetic>')) return 'Other';
  for (const f of ['fable', 'opus', 'sonnet', 'haiku']) if (s.includes(f)) return f.charAt(0).toUpperCase() + f.slice(1);
  return 'Other';
}

module.exports = { LocalUsage };
