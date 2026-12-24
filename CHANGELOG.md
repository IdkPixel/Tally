# Changelog

All notable changes to Tally are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Emails are hidden: only the @ and the domain are shown, for example `••••••@gmail.com`. Click one to show it in full, and again to hide it. An email inside an organization name is hidden too.

### Fixed
- Linking an account to the shared history no longer deletes a clashing file that has the same size but different content. It now goes to the backup folder like any other clash.

## [1.0.0] - 2026-12-23

First public release.

### Added
- Monitor several Claude Code accounts side by side. Each account is its own config folder (`CLAUDE_CONFIG_DIR`).
- Automatic plan detection: Pro, Max 5x, Max 20x, Team and Enterprise.
- Live usage: the current 5-hour session, the weekly limit and per-model weekly limits, each with a reset countdown.
- Local activity from Claude Code transcripts: tokens today and this week, a 7-day chart, the last 24 hours, and a breakdown by model.
- Interactive charts with hover tooltips.
- "Open Claude Code" asks which folder to work in and how to start: a new chat, continue the last one, or pick a chat.
- Shared chat history across accounts through directory junctions, with a safe merge and backups of clashing files.
- Tray icon that shows usage, plus desktop alerts at a configurable threshold, 95% and 100%.
- Add an account by signing in (`claude auth login` in a dedicated folder) or by importing an existing folder.
