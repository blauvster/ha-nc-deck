# Changelog

Versions follow [Semantic Versioning](https://semver.org/). The version in
`custom_components/nextcloud_deck/manifest.json` is the source of truth.
Releases are GitHub releases tagged `vX.Y.Z`, which is what HACS installs.

## 0.1.1 — 2026-12-22

- Add an integration icon, shown by Home Assistant 2026.3 and later.

## 0.1.0 — 2026-12-22

First release.

- **Setup:** config flow with a Nextcloud app password and reauthentication.
- **Board card:** add, drag, edit, duplicate, move, archive and delete cards;
  add, rename, reorder and delete lists; manage labels; filter.
- **Card details:** Markdown description with checklists, dates, done, colour,
  labels, assignees, attachments, and comments with replies.
- Tested with Deck 1.18.5 (Nextcloud 34) and 1.19.3 (Nextcloud 35).
