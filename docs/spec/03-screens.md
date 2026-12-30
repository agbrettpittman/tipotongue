# 03 — Screens

Bottom navigation with four tabs: **People**, **Due**, **Web**, **Settings**. A floating **+** button on People and Due opens quick-add.

## People (home)

- Search box at the top (see [02 › Search](02-data-model.md#search)); filter chips beneath it.
- Sort: Recently added (default), Recently contacted, Met date, Name.
- Each row: avatar, display name, subtitle, and a small "due" dot if a reminder is due or overdue.
- The subtitle is their first circle (one where they have a role comes first, shown as "Pastor at Church"), then the first thing they have from an ordered list (Settings → People list subtitle): description, relationship to me ("My brother"), their newest other relationship ("Liam’s girlfriend"), place met, date met, last contact, next reminder, phone number, first line of notes, and any custom fields you add ("Hair: brown"). Each can be turned off or moved, and it never repeats what the title already shows.
- Long-press a row: Log contact · Archive · Delete. When the person is linked to a phone contact, Delete offers **Only here** or **Here and phone**; the second also deletes the phone contact, including from any account it syncs with.
- While a search, filter or circle is on, **Delete all** next to the count deletes everyone in the results after one confirmation (photos included). If any are linked to phone contacts, it offers the same **Only here** / **Here and phone** choice. It never appears on the unfiltered list.

## Quick-add (bottom sheet)

Optimized for "I'm standing on a cruise deck and just finished talking to someone".

| Field | Default |
|---|---|
| Description | Focused, keyboard open |
| Name | Empty |
| Met on | Today |
| Met at | Last-used place, one tap to clear (you often meet several people in the same place) |
| Circles | Last-used circles as chips you can toggle |
| Photo | Camera / gallery buttons |
| 📍 Use current location | Off; tap to fill met_lat/lng and reverse-geocode into Met at |

**Save** returns to the list. **Save & add details** opens the detail page. The only thing quick-add needs is *any one* non-empty value; otherwise Save is disabled.

Android app shortcut (long-press launcher icon → "Add person"): deferred to phase 2. Expo SDK 58 has no official Android shortcuts module, so it needs a custom config plugin.

## Person detail

Opens in **View**: a read-only summary of only what's filled in, so everything known can be scanned at once. **Edit** in the top bar switches to the editable layout below, and **Done** goes back. Someone with nothing but a name (or just added from quick-add's **+ Details**) opens straight in Edit. The page doesn't remember the mode between visits.

View shows, skipping anything empty: photo, name, description, circles; the reminder and Log contact / Call / Text (actions, so they stay); a card with **Met** ("~Apr 2025 at RLC") and **Last contact**; each filled field as label and value, grouped by section; relationships (tap to open them); the linked phone contact; links (tap to open); notes; the 3 newest timeline entries with **Show all**. Tapping a field switches to Edit with that field open. Archive and Delete are only in Edit.

Edit, top to bottom:

1. **Header:** photo (tap to change source, see [05](05-integrations.md#photo-sources)), name, description, circles (with their role, e.g. "Church · Pastor"; set in the circles sheet under each picked circle).
2. **Met card:** "Met ~Apr 2025 at RLC".
3. **Reminder chip:** "Reach out around Jan 12" / "Overdue 3 days" / "Set reminder". Tapping it opens the reminder editor ([04](04-reminders.md)).
4. **Actions row:** Log contact · Call · Text · open linked phone contact · one icon per social link.
5. **Fields**, grouped by `section`. Only fields that have values are shown.
6. **"Add details" row:** chips for each `suggested` field not yet filled (Hair, Eyes, Skin…). Tapping one adds it with the editor open.
7. **+ Add field** (see below).
8. **Relationships:** each row is the other person (or "Me") and what they are to this person: "Ava · Girlfriend". Tap to open them, long-press to edit or remove. **+ Add** picks a label for each side and one or more people at once, so "three friends of my brother" is one step. **Web** opens the Web tab centered on this person.
9. **Links** (phone, email, socials).
10. **Notes** (Markdown).
11. **Timeline:** interactions, newest first, with "+ Add" at the top. Tap an entry to edit its date, kind, note and whether it counts as contact, or to delete it; circle entries have only a date and text. Changing someone's circles here adds "Joined Church" / "Left Gym" entries dated today, not counted as contact, so you still know where you knew someone from after they leave. Undoing a change the same day removes that day's entry instead. Quick-add doesn't log circles (Met covers that moment).

In Edit, changes save as you type (and on blur or leaving), so Done never discards anything.

Phase 1.5 splits this page into tabs: **Details** (items 1–10) · **Threads** ([07](07-threads.md)) · **Timeline**.

### Adding a field from the contact page

1. Tap **+ Add field** and a picker opens with a search box.
2. As you type, matching existing field definitions are listed (including archived ones, shown greyed out with "restore").
3. If there's no exact match, the last row is **Create "Church history"**.
4. Creating it asks only for the **type** (defaults to `text`) and, optionally, a section. One screen, two taps.
5. The new `field_def` exists from then on, and **+ Add field** offers it on every contact.

### Rich-text fields

`long_text` fields and Notes support Markdown with nested bullets (your Obsidian notes use nested lists heavily). Phase 1 uses a plain multiline input (Markdown is stored as typed, not rendered). A rendered preview is phase 2.

## Due

- Sections: **Overdue**, **Today**, **This week**, **Upcoming**.
- Row actions: **Done** (logs a `counts_as_contact` interaction dated today and re-rolls the next date) · **Snooze** (1 day / 3 days / 1 week / pick a date) · open person.
- Tapping the daily notification opens here.

## Web

How everyone connects to each other and to you.

- You ("Me") and everyone with at least one relationship; **Everyone** also shows people with none. Archived people are left out.
- Anyone not tied to you, even through other people, is grouped in a titled box by circle: their first active circle, or their first inactive one when none are active (A–Z, as on their page). Links between groups are still drawn. Those with no circle have no box: they sit near a box they're linked to, or are packed together when linked to none. A single-circle view isn't split up.
- Circle chips across the top narrow it to one circle: its members and the relationships among them, plus you if any of them is linked to you. Members with no links inside the circle still show. Each member's role in the circle shows under their name and on their card. Settings → Circles → a circle → **See how they’re connected** opens the same view.
- Laid out once on open and stays still: each connected group is laid out force-directed (linked people pull together, everyone else pushes apart), then the groups are arranged around yours by trying many spots for each and keeping the ones where lines between groups are short and cross few other groups, without spreading out too far. Some long lines can remain in a busy web. Lines also avoid running over other people. Unlinked people are packed in rows below everyone else.
- Drag to pan, pinch to zoom, **Fit** to see everything.
- Tap a person to highlight their connections, with each line labeled from their side. Labels only show when zoomed in far enough to read them; zoomed out, the card says "zoom in to see how". Tap again, or **Open**, to go to their page. Tap empty space to clear.

## Settings

- **Fields:** list of all field definitions. Rename, change section, reorder, archive. You can change the type only between compatible types (text ↔ long_text, choice → multi_choice).
- **Circles:** groups you know people from (Church, Gym, Work); someone can be in several. Rename, merge, delete (removes the circle only; people are kept). Stored as `tag` in the database. **Active** switch: turn it off for a circle you're no longer part of (old church, high school). An inactive circle still shows on people's pages (muted) and in their subtitle after active ones, and search still finds it. **Suggested** switch: circle pickers (quick-add, the circles sheet, People filters, the Web) show suggested circles and any already chosen as chips, then **🔍 N more** (or **🔍 Search**). That opens a searchable A–Z list of every circle with its people count and "inactive" label; in quick-add and the circles sheet you can tick several, elsewhere picking one closes it. The search chip only shows when some circle isn't suggested. Turning Active off also turns Suggested off.
- **People list subtitle:** order and on/off for each subtitle source; add custom fields.
- **Relationship labels:** rename, merge, delete (also deletes the relationships that use it).
- **Reminders:** digest time (default 9:00), default interval and variation for new rules.
- **Backup & export:** see [06](06-build-and-roadmap.md#backup).
- **Phone contacts:** import people, or tie loose contacts to someone; see [05](05-integrations.md#phone-contacts).
- **Import from Obsidian:** see [05](05-integrations.md#obsidian-import).
- **Theme:** follow system / light / dark.
- **Updates:** once a day when the app opens, it asks GitHub for the latest release (no account or personal data involved). If it's newer than this install, Settings gets a badge and a card at the top; **Download** opens the APK in the browser, and Android installs it over the old one with your data kept. **About** shows the version; tap it to check now.
