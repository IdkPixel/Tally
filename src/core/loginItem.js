'use strict';
// Settings for "Launch at sign-in". Tally.exe unpacks itself to a temporary folder that is
// removed on exit, so Windows has to start the original file instead of the running one.

function loginItem(enabled, env = process.env) {
  const item = { openAtLogin: !!enabled, args: ['--hidden'] };
  if (env.PORTABLE_EXECUTABLE_FILE) item.path = env.PORTABLE_EXECUTABLE_FILE;
  return item;
}

// `current` is what Windows has for this exe. Registering it again would turn it back on for
// someone who turned it off in Windows, so that is only done if it isn't there.
function needsRegistering(current) {
  return !(current.launchItems || []).length;
}

module.exports = { loginItem, needsRegistering };
