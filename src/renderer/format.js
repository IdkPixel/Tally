'use strict';
/* exported Fmt */
const Fmt = {
  esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  // Hides the name of any email in a text; the @ and the domain stay.
  maskEmail(s) {
    return String(s == null ? '' : s).replace(/[^\s@]+(?=@[^\s@]+\.[^\s@])/g, '••••••');
  },
  tokens(n) {
    if (n == null) return '–';
    if (n >= 999.5e6) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 999.5e3) return (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'K';
    return String(Math.round(n));
  },
  pct(n) {
    if (n == null) return '–';
    return n < 9.95 && n % 1 ? n.toFixed(1) : String(Math.round(n));
  },
  countdown(iso) {
    if (!iso) return '—';
    const ms = Date.parse(iso) - Date.now();
    if (ms <= 0) return 'a moment'; // read as "Resets in a moment"
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
    return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  },
  resetDay(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  },
  ago(ts) {
    if (!ts) return 'never';
    const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 5) return 'just now';
    if (s < 60) return `${s}s ago`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h}h ago`;
    return `${Math.round(h / 24)}d ago`;
  },
  level(p, meter) {
    const warn = (meter && meter.warning) || 75;
    const crit = (meter && meter.critical) || 90;
    if (p == null) return '#6c6c7e';
    if (p >= crit) return '#ff5d6c';
    if (p >= warn) return '#ffb84d';
    return null; // use account color
  },
  // Limits that say something about now: the account can be checked and the window hasn't reset.
  currentLimits(a) {
    const u = this.signedIn(a) && a.usage ? a.usage : {};
    const now = (w) => (w && !(w.resetsAt && Date.parse(w.resetsAt) <= Date.now()) ? w : null);
    return { session: now(u.session), weekly: now(u.weekly) };
  },
  signedIn(a) {
    return a.status !== 'signed_out' && a.status !== 'expired';
  },
  busiestSession(accounts) {
    const used = (a) => (this.currentLimits(a).session || { percent: -1 }).percent;
    return accounts.reduce((best, a) => (used(a) > (best ? used(best) : -1) ? a : best), null);
  },
  // The account whose tightest limit is the lowest, as { a, p }.
  mostHeadroom(accounts) {
    return accounts.reduce((best, a) => {
      const used = Object.values(this.currentLimits(a)).filter(Boolean).map((w) => w.percent);
      const p = Math.max(...used);
      return used.length && (!best || p < best.p) ? { a, p } : best;
    }, null);
  },
  initials(label) {
    const parts = String(label || '?').trim().split(/\s+/);
    return ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  },
  dayLabel(date) {
    const d = new Date(date + 'T12:00:00');
    return d.toLocaleDateString('en-US', { weekday: 'short' });
  },
  // Accounts that can't be checked keep old data, which says nothing about the others.
  oldestData(accounts) {
    const times = accounts.filter((a) => a.status !== 'signed_out' && a.status !== 'expired')
      .map((a) => a.usage && a.usage.fetchedAt).filter(Boolean);
    return times.length ? Math.min(...times) : 0;
  },
  greeting() {
    const h = new Date().getHours();
    if (h < 5) return 'Working late';
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  },
};
