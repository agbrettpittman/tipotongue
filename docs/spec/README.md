# Personal CRM — Spec

Working name: **Acquaint** (placeholder).

A fast, offline, Android-only "better contacts" app for people you meet: many of them nameless, most of them met once. Every field is optional. You can describe people in rich detail, add your own reusable fields, and get reminders to reach out at irregular intervals so the reminders don't look automated.

| Doc | Covers |
|---|---|
| [01-overview.md](01-overview.md) | Problem, goals, non-goals, guiding principles |
| [02-data-model.md](02-data-model.md) | SQLite schema, custom field system, display-name fallback |
| [03-screens.md](03-screens.md) | Screens, quick-add, inline field creation, search |
| [04-reminders.md](04-reminders.md) | Jittered reminder algorithm, daily digest notifications |
| [05-integrations.md](05-integrations.md) | Phone contacts, social links, photo sources, Obsidian import |
| [06-build-and-roadmap.md](06-build-and-roadmap.md) | Stack, distribution via GitHub, backup, phases |
| [07-threads.md](07-threads.md) | Threads: ongoing things in people’s lives to follow up on |

## Key decisions

- **Stored only on the phone, one device.** SQLite inside the app with no server and no sync, so sync conflicts can't happen.
- **Every field uses one system.** Hair, eyes, Job and so on come pre-loaded but are ordinary field definitions, the same kind you create yourself.
- **Reminders vary their dates.** The next date is the last contact plus the interval, plus or minus a random number of days. It's picked once and saved, not re-picked each time the app opens.
- **One daily digest notification.** It replaces separate notifications per person.
- **Photos come from the camera/gallery or the linked phone contact.** Social media is links only, with no API integrations.
- **Distribution:** a GitHub Actions build produces a signed APK and attaches it to a GitHub Release. Obtainium can watch those releases and install updates.

## Open questions

1. App name.
2. Should pre-loaded fields (Hair, Eyes, …) appear empty on every contact, or only once filled? Proposed: they sit collapsed in an "Add details" row until filled ([03](03-screens.md#person-detail)).
3. Do you want birthdays/anniversaries (yearly one-off reminders) in phase 1 or later? Currently phase 2.
4. Location capture on quick-add: off by default, or on? Proposed: a "Use current location" button, never automatic.
5. Name for [threads](07-threads.md): **Threads** (ongoing, something you follow and close) or **Stories**? Proposed: Threads.
6. Which phase for threads? Proposed: phase 1.5, right after on-device fixes and before the Obsidian importer.
