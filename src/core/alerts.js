'use strict';
// Decides when a limit deserves a notification: once per level and per window.

// Returns the limits that reached a new level, as [limit, level], and remembers them in `seen`.
function newLevels(seen, accountId, usage, warnAt) {
  if (!usage || !usage.limits) return [];
  const levels = [...new Set([warnAt, 95, 100])].sort((a, b) => a - b);
  const out = [];
  for (const l of usage.limits) {
    const key = accountId + '|' + l.kind + '|' + l.label + '|' + (l.resetsAt || '');
    const hit = levels.filter((v) => l.percent >= v).pop() || 0;
    if (hit <= (seen.get(key) || 0)) continue;
    seen.set(key, hit);
    out.push([l, hit]);
  }
  return out;
}

// What was already passed in the saved limits is not news, but anything after that is.
// Without saved limits, the first check only sets the starting point.
function watchAlerts(monitor, { warnAt, seen, notify }) {
  const id = monitor.account.id;
  let started = !!monitor.usage;
  newLevels(seen, id, monitor.usage, warnAt());
  monitor.on('usage', (usage) => {
    const reached = newLevels(seen, id, usage, warnAt());
    if (started) for (const [limit, level] of reached) notify(limit, level);
    started = true;
  });
}

module.exports = { watchAlerts };
