# Contributing

Thanks for helping improve Tally!

## Setup

```bash
git clone https://github.com/iSixyy/tally.git
cd tally
npm ci
npm start
```

Requires Node.js 22+ and Windows 10/11 for running the app. Tests and lint also run on Linux.

## Before opening a pull request

```bash
npm run check   # ESLint + unit tests
```

- Keep pull requests focused: one change per PR.
- Logic in `src/core` should come with tests in `test/`. Tests must use temporary folders and never touch a real `~/.claude`.
- Never commit tokens, emails or screenshots with personal data.
- If you change behaviour users will notice, update `README.md` and `CHANGELOG.md` under an `Unreleased` heading.

CI runs lint, tests on Windows and Linux, a Windows packaging build, and dependency review. All checks must pass before merging.

## Project layout

| Path | What it does |
|---|---|
| `src/main.js` | Electron main process: window, tray, IPC, notifications, terminal launcher |
| `src/core/api.js` | Usage and profile endpoints, token renewal, plan detection |
| `src/core/monitor.js` | One monitor per account: polling, live activity, snapshots |
| `src/core/localUsage.js` | Incremental parser for Claude Code transcripts |
| `src/core/projects.js` | Folders an account has used, for the "Open Claude Code" picker |
| `src/core/sharing.js` | Shared chat history (junctions, merge, backup) |
| `src/core/store.js` | Account list, settings and cache |
| `src/renderer/` | The UI (plain HTML/CSS/JS, no build step) |

## Releasing (maintainers)

1. Bump `version` in `package.json` and add a section to `CHANGELOG.md`.
2. Commit, then tag: `git tag v1.2.3 && git push origin v1.2.3`.
3. The **Release** workflow builds the installer and the portable exe and publishes the GitHub release.
