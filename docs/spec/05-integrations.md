# 05 — Integrations

## Phone contacts

Uses `expo-contacts` (`READ_CONTACTS` permission, requested the first time you link or import a contact), plus the local module `modules/phone-contacts` for anything that edits a contact.

One contact on the phone is often several linked **copies**, one per account (Google, Samsung account, phone, SIM, WhatsApp). `expo-contacts` can't tell them apart: it adds data to one arbitrary copy, and its `patch()` deletes the name from all the others, which makes Android split them into nameless duplicates. So don't use its `patch`, `setImage`, `addPhone` or `addEmail` on existing contacts.

- **Link:** pick a contact from a searchable list. Store `phone_contact_id` (expo-contacts SDK 58 does not expose the Android lookup key).
- **Shown from the contact:** phone numbers and emails, displayed read-only under Links with a "from Contacts" badge. They're **not copied**, so the phone contact stays the source of truth.
- **Actions:** Call / Text use the contact's primary number. Tapping the contact's name opens a menu: Open in Contacts · Update phone contact from here · Link a different contact · Unlink.
- **Update phone contact from here:** brings every copy of the contact up to date with the person's name (last word as the family name, so "Liam J Okafor" sorts under Okafor), their photo if it was set in the app rather than taken from the contact, and any phone numbers and emails from Links that copy doesn't have yet (numbers compared by their last 10 digits, emails ignoring case). A copy with no name gets one; a middle name or title that only the phone has doesn't count as a difference. On a rename the copies are pinned together so Android doesn't split them. Copies that don't take edits (WhatsApp, SIM) are left alone. It shows exactly what will change, and in which accounts, and asks first. It never removes numbers, emails or copies. Changes reach whatever account the contact syncs with.
- **Photo:** the phone contact can be the photo source (see below).
- **Stale link:** if the ID no longer resolves, show "Contact link broken" with a Relink button. Automatic re-matching by name + phone is phase 2.
- **Promote to phone contact:** when someone becomes a real friend, "Create phone contact" opens the system contact form pre-filled with the name and links, then links the result.
- **Loose contacts:** Settings → Phone contacts → Loose contacts lists every phone contact, from any account, that no person is linked to. Ones that look like someone (same number, email or name) come first with a suggestion. Picking a person joins the contact to theirs, so the phone shows one contact, or links it if they have none. Nothing is deleted, and it can be undone by unlinking in the Contacts app.
- **Import:** Settings → Phone contacts → Import people lists every contact not yet linked to anyone, with search, a checkbox per contact and "Select all" (all matching when searching). Each one picked becomes a person linked to that contact, with its name and photo. A display name that is only the contact's number or email counts as no name. Contacts without a name are hidden unless you tick "Show N without a name", so hundreds of nameless contacts synced from a work account don't come in through "Select all". Imports over 20 people ask first. People are saved in batches of 50, so an interrupted import keeps what it finished.
- Writes to phone contacts only through that form, "Update phone contact from here", tying a loose contact, and "Here and phone" on delete, each confirmed first. The app never edits them silently.

## Social links

Links only: no social media APIs, no sign-ins. Handles and URLs are stored in the `link` table. Tapping one opens the native app through its URL, falling back to the browser:

| Kind | Opens |
|---|---|
| instagram | `https://instagram.com/<handle>` |
| facebook | stored profile URL (Facebook handles are unreliable, so store the full URL) |
| linkedin | `https://linkedin.com/in/<handle>` |
| x | `https://x.com/<handle>` |
| bluesky | `https://bsky.app/profile/<handle>` |
| mastodon | `https://<instance>/@<user>` |
| github | `https://github.com/<handle>` |

**Share-to-app (phase 2):** register as an Android share target for text/URLs. Sharing a profile from Instagram, LinkedIn or elsewhere into the app asks "Add to which person?" (or a new person) and creates the link automatically.

## Photo sources

You pick one active source per person. Every source caches its image to `photo_path`, so the list loads instantly.

| Source | How | Phase |
|---|---|---|
| Local | Camera or gallery, with square crop (`expo-image-picker`) | 1 |
| Phone contact | Photo from the linked contact (`expo-contacts`, image field); copied into app storage when linked, refreshed when the detail page opens if older than 7 days | 1 |

If the linked contact has no photo, the picker shows "No photo on this contact" and keeps the current one. If a contact's photo is ever synced from another app (e.g. Google Contacts), it comes along automatically.

For people you only know from social media: screenshot their profile, then use "Photo from gallery" with crop.

## Obsidian import

Your existing People notes (`Shared Notes/Personal/People` in your vault) have no frontmatter. Their structure is:

```
People/<Group>/<Name>.md
  <preamble text>            e.g. "Showed up 4/27/25."
  ## Description
  ## Job / Hobbies / Family / Church History / Other
  # Food Preferences → ## Likes / ## Dislikes
```

Mapping:

| Obsidian | App |
|---|---|
| File name | `name` |
| Parent folder (RLC, Work) | tag |
| Text before the first heading | `notes`; if it contains a date (`4/27/25`), also set `met_on` |
| `## Description` | Distinguishing features (or `notes` if you'd rather) |
| `## Job`, `## Hobbies`, `## Family` | Matching pre-loaded fields |
| `## Likes` / `## Dislikes` under Food Preferences | Food likes / Food dislikes (one list item per line) |
| Any other `##` heading (Church History, Other) | A new `long_text` field with that heading's name |
| Placeholder text like `_Unsure_` | Skipped |

Flow: Settings → Import from Obsidian → pick the `People` folder through Android's folder picker (Storage Access Framework) → a preview screen shows each person and how their sections map → Import.

There are only 4 notes today, so typing them in by hand is a valid alternative. The importer is in phase 2 as a convenience, not as a blocker.
