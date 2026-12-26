# 06 — Build, Backup & Roadmap

## Stack

Proposed dependencies. Not installed yet; the list needs your OK before setup.

| Concern | Choice | Why |
|---|---|---|
| Framework | React Native + **Expo** (current SDK), TypeScript | React is your default; Expo modules cover contacts, notifications and the file system |
| Navigation | `expo-router` | File-based routes, standard in current Expo |
| Database | `expo-sqlite` | On-device, synchronous API, no server |
| Query layer | **Decision:** hand-written SQL with a small repository layer, *or* Drizzle ORM | Proposed: plain SQL. The schema is small and avoids another dependency. Move to Drizzle if migrations get painful |
| Contacts | `expo-contacts` | |
| Notifications | `expo-notifications` | |
| Photos | `expo-image-picker`, `expo-image` | Crop on pick; cached rendering |
| Location | `expo-location` | Only on tap |
| Files / backup | `expo-file-system` (folder access through Android's Storage Access Framework), `expo-sharing` | |
| Tests | Jest (`jest-expo`) | Scheduler, display-name fallback, importer parser, repository layer |

No backend. FastAPI only comes in if sync or a desktop client ever becomes a goal.

### Migrations

`PRAGMA user_version` + ordered migration functions run at startup inside a transaction. Every schema change ships with a migration. Never edit a migration that has already shipped.

## Distribution (Android, from GitHub)

- Build the APK on a Windows PC with `scripts/release.ps1` (`npx expo prebuild` + Gradle `assembleRelease`, `arm64-v8a` only), which also signs it and publishes a GitHub Release. The same build can be started by hand in GitHub Actions as a backup. This avoids EAS cloud build quotas.
- Signing keystore kept in `%USERPROFILE%\.tipotongue` with its password encrypted for that Windows account, and as an encrypted GitHub secret for the backup build. **Risk:** if the keystore is lost, Android refuses to install updates over the existing app, so you'd have to uninstall, which wipes the data unless you restore a backup. Keep an offline copy of the keystore.
- On the phone: install **Obtainium** and point it at the repo, so you get update notifications straight from GitHub Releases.
- The repo can be private; Obtainium supports a GitHub token for private repos.

## Backup

One device and no sync means the phone is the only copy, so backup is phase 1, not an afterthought.

- **Export format:** a single `tipotongue-backup-YYYY-MM-DD-HHMM.json` (no zip library needed) containing:
  - `tables`: every table, human-readable
  - `photos`: images, base64-encoded
  - Markdown export (one file per person, for Obsidian) is phase 2.
- **Automatic backup:** pick a backup folder once in Settings. On app open, if the last backup is more than 24 h old, write a new backup there and keep the last 14. Running on app open is more reliable than Android background jobs.
- **Pair it with Syncthing:** point the backup folder at a Syncthing-shared folder. The app only ever *writes new files* and never edits synced ones, so Syncthing has nothing to conflict on, and you get an off-phone copy for free.
- **Restore:** Settings → Restore from backup → pick a backup file → confirm (it replaces all data; a fresh backup of the current state is made first).
- Android's built-in Auto Backup (Google Drive, 25 MB cap) is left on as a bonus but not relied on.

## Roadmap

### Phase 1 — MVP (usable daily)
- People list, search, filters, sort
- Quick-add screen (launcher shortcut moved to phase 2)
- Person detail with inline editing
- Field system: pre-loaded fields, **inline create**, Settings → Fields manager
- Tags
- Interactions timeline + Log contact
- Reminder rules with variation, Due tab, snooze, daily digest notifications
- Local photos (camera/gallery + crop)
- Links (stored + tap to open)
- Link phone contacts (numbers, call/text actions, contact photo as photo source, "Create phone contact")
- Import from phone contacts (pick some or all)
- Loose contacts: tie phone contacts no one is linked to
- Relationships between people and you, with custom labels and a Web view
- Bulk delete from search results; nameless phone contacts hidden on import
- Update check against GitHub releases, with a download link
- Circles (renamed from tags) with a per-circle Web view; roles within a circle (Pastor, Owner); configurable People list subtitle; delete from phone contacts too
- Inactive and suggested circles, a searchable circle list in pickers, and automatic "Joined / Left" timeline entries
- Person page opens in a read-only View with an Edit mode; push name, numbers and emails to the linked phone contact
- Backup/export/restore, automatic backup folder
- Signed APK via GitHub Actions
- Unit tests for scheduler, fallback naming, migrations

### Phase 1.5 — Threads
- [Threads](07-threads.md): per-person tab, multiple people per thread, open/closed/pinned, updates, ask-after dates in Due

### Phase 2 — Connected
- Obsidian importer
- Android share target ("Add link to person")
- One-off and yearly reminders (birthdays)

### Phase 3 — Nice-to-haves
- Home-screen widget: quick-add button + today's due count
- "On this day": people you met a year ago
- Simple stats: people met per month, places

## Risks

| Risk | Mitigation |
|---|---|
| Data loss (single device) | Automatic backup to a Syncthing folder from phase 1 |
| Lost signing key blocks updates | Offline keystore copy; restore-from-backup flow tested |
| Notifications silently not firing (battery optimisation on some Android brands) | Fallback weekly notification; in-app Due tab is the source of truth; in Settings, link to the system screen that exempts the app from battery optimisation |
| Custom-field sprawl ("Hair" vs "hair colour") | Case-insensitive unique names; fuzzy match in the picker ("Did you mean Hair?"); merge fields in Settings (phase 2) |