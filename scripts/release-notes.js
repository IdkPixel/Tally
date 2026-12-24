'use strict';
// Prints the CHANGELOG section for a tag (e.g. v1.0.0) to use as release notes.
const fs = require('fs');
const path = require('path');

const tag = (process.argv[2] || '').replace(/^v/, '');
const changelog = fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8');
const lines = changelog.split('\n');
const start = lines.findIndex((l) => l.startsWith('## ') && l.includes(tag));
let body = '';
if (start >= 0) {
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  body = (end >= 0 ? rest.slice(0, end) : rest).join('\n').trim();
}
const install = [
  '### Download',
  'Pick the one you prefer. Both are the same app and use the same accounts and settings.',
  '',
  '- **Tally-Setup-' + tag + '.exe**: installer. Smaller download, Start Menu shortcut and an uninstaller.',
  '- **Tally.exe**: a single file, nothing to install. It is bigger because it is not compressed, so it opens in about a second. To update, quit Tally and replace the file.',
  '',
  'The builds are not code-signed yet, so Windows SmartScreen may warn on first launch. Choose **More info → Run anyway**. You can compare the file against `SHA256SUMS.txt`.',
].join('\n');
process.stdout.write((body || 'See CHANGELOG.md.') + '\n\n' + install + '\n');
