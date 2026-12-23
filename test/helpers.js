'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'tally-' + prefix + '-'));
}

function write(p, content) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

// One assistant transcript line as Claude Code writes it.
function line({ id, t = Date.now(), cwd = 'D:\\Work', model = 'claude-opus-5-5', input = 10, output = 5, cacheWrite = 0, cacheRead = 0 }) {
  return JSON.stringify({
    type: 'assistant',
    cwd,
    timestamp: new Date(t).toISOString(),
    requestId: 'req_' + id,
    message: {
      id: 'msg_' + id,
      model,
      usage: { input_tokens: input, output_tokens: output, cache_creation_input_tokens: cacheWrite, cache_read_input_tokens: cacheRead },
    },
  }) + '\n';
}

module.exports = { tmpDir, write, line };
