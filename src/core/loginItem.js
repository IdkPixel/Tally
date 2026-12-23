'use strict';
// Settings for "Launch at sign-in". Tally.exe unpacks itself to a temporary folder that is
// removed on exit, so Windows has to start the original file instead of the running one.

function loginItem(enabled, env = process.env) {
  const item = { openAtLogin: !!enabled, args: ['--hidden'] };
  if (env.PORTABLE_EXECUTABLE_FILE) item.path = env.PORTABLE_EXECUTABLE_FILE;
  return item;
}

module.exports = { loginItem };
