'use strict';

// Milliseconds as "2d 3h", "1h 5m" or "12m", rounded before splitting so it never says "1h 60m".
function duration(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(min / 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return h ? `${h}h ${min % 60}m` : `${min}m`;
}

module.exports = { duration };
