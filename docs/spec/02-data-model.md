# 02 — Data Model

SQLite via `expo-sqlite`. IDs are UUIDv7, so they sort by creation time and stay stable in exports. All timestamps are ISO-8601 UTC strings. Calendar dates without a time (met-on, interactions) are `YYYY-MM-DD`.

## Tables

### `person`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| name | TEXT NULL | Whatever you know: "Veronika", "Gavin Anderson", or nothing |
| description | TEXT NULL | Short label: "Blonde kid, UK Cruise" |
| met_on | TEXT NULL | Date, may be approximate |
| met_on_approx | INTEGER | 1 = "around then" (shown as "~Apr 2025") |
| met_place | TEXT NULL | Free text: "RLC", "UK cruise" |
| met_lat / met_lng | REAL NULL | Only when "Use current location" is tapped |
| notes | TEXT NULL | Markdown, free-form |
| photo_source | TEXT | `none` \| `local` \| `phone_contact` |
| photo_path | TEXT NULL | Cached image file in app storage, whatever the source |
| photo_refreshed_at | TEXT NULL | For the phone-contact source |
| phone_contact_id | TEXT NULL | Android contact ID (see [05](05-integrations.md)) |
| archived | INTEGER | Hidden from list, kept in search with a toggle |
| created_at / updated_at | TEXT | |

### `field_def` — the reusable field catalog
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| name | TEXT UNIQUE | Case-insensitive unique: "Hair", "Church history" |
| type | TEXT | `text` \| `long_text` \| `choice` \| `multi_choice` \| `list` \| `number` \| `date` |
| options | TEXT NULL | JSON array, for `choice`/`multi_choice`. You can add options inline |
| section | TEXT NULL | Grouping on the detail page: "Appearance", "Life", "Preferences" |
| sort_order | INTEGER | |
| suggested | INTEGER | 1 = offered in the "Add details" row on every person |
| archived | INTEGER | Hidden from pickers; existing values still shown |

### `field_value`
| Column | Type | Notes |
|---|---|---|
| person_id | TEXT FK | |
| field_id | TEXT FK | |
| value | TEXT | Plain string for scalar types; JSON array for `multi_choice`/`list` |
| PK | (person_id, field_id) | One value per field per person |

### `tag` and `person_tag` (shown as "circles")
Groups such as "RLC", "Work", "Cruise 2025". Each person can have many. The app calls them circles; the tables keep the old name so backups stay compatible. `person_tag.role` (optional text) is what the person is in that circle, e.g. "Pastor" or "Owner". `tag.active` (default 1) is off for circles you're no longer part of (an old church, high school): they stay on people's pages. `tag.suggested` (default 1) shows the circle as a chip in pickers; otherwise it's found with 🔍 Search. Turning a circle inactive also turns suggested off. Your Obsidian subfolders map directly to tags.

### `link`
| Column | Type | Notes |
|---|---|---|
| id, person_id | | |
| kind | TEXT | `phone` \| `email` \| `instagram` \| `facebook` \| `linkedin` \| `x` \| `bluesky` \| `mastodon` \| `github` \| `website` \| `other` |
| value | TEXT | Handle, number, address or URL |
| label | TEXT NULL | "work", "finsta" |

### `interaction` — the timeline
| Column | Type | Notes |
|---|---|---|
| id, person_id | | |
| on_date | TEXT | Date |
| kind | TEXT | `met` \| `text` \| `call` \| `social` \| `other` \| `circle` (logged automatically: "Joined Church", "Left Gym"; never counts as contact) |
| note | TEXT NULL | "Came again on Father's Day" |
| counts_as_contact | INTEGER | Default 1; resets the reminder timer |

### `reminder_rule` — at most one per person
| Column | Type | Notes |
|---|---|---|
| person_id | TEXT PK FK | |
| interval_value | INTEGER | e.g. 1 |
| interval_unit | TEXT | `day` \| `week` \| `month` |
| jitter_days | INTEGER | ± days, capped (see [04](04-reminders.md)) |
| anchor_date | TEXT | Last contact, or the rule's creation date if there hasn't been one |
| next_due | TEXT | Rolled once and stored |
| snoozed_until | TEXT NULL | |
| active | INTEGER | Pause without losing settings |

### `relation_label` — words for relationships
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| name | TEXT UNIQUE | Case-insensitive unique: "Friend", "Brother", "Girlfriend" |
| pair_id | TEXT NULL FK | The label last used on the other side, suggested next time ("Girlfriend" → "Boyfriend"). Null means the same word |

Ships with Friend, Partner, Spouse, Sibling, Parent ↔ Child, Relative, Coworker, Boss ↔ Employee, Roommate, Neighbor. You add more while adding a relationship.

### `relationship`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| a_id | TEXT NULL FK | Null means you ("Me") |
| b_id | TEXT FK | |
| a_label_id | TEXT FK | What a is to b |
| b_label_id | TEXT FK | What b is to a |
| note | TEXT NULL | "Met at Josh's birthday" |
| created_at | TEXT | |

Each side has its own label, so "Ava is Liam's girlfriend, Liam is Ava's boyfriend" is one row. A relationship with you always stores you on the a side. Deleting a person or a label deletes its relationships.

## Why one field system

Built-in and custom fields are the same thing. The app ships with pre-loaded `field_def` rows; you create more. This means:
- No schema changes when you add a field. A new field is just a row.
- Built-in fields can be renamed, reordered or archived like any other.
- Search, export and import handle every field the same way.

The trade-off: field values are stored as text, so you can't sort numerically across people without casting. That's fine at personal scale (hundreds to low thousands of people).

## Pre-loaded fields

Taken from the sections in your Obsidian People notes plus the traits you mentioned:

| Section | Field | Type |
|---|---|---|
| Appearance | Hair | choice (Blonde, Brown, Black, Red, Gray, Bald, Dyed…) + free entry |
| Appearance | Eyes | choice |
| Appearance | Skin | choice |
| Appearance | Height / build | text |
| Appearance | Clothing style | multi_choice (Alternative, Preppy, Athletic, Business, Casual…) |
| Appearance | Distinguishing features | long_text (tattoos, piercings, glasses…) |
| Life | Job | long_text |
| Life | Hobbies | list |
| Life | Family | long_text |
| Preferences | Food likes | list |
| Preferences | Food dislikes | list |

A `choice` field always lets you type a new option, which is saved to `options` for next time.

## Display-name fallback

The list needs a title for every person, which is the first non-empty of:

1. `name` (plus `description` as the subtitle, if both exist)
2. `description`
3. `"Met " + met_on + " · " + met_place` (whichever parts exist)
4. The first tag + creation date: "RLC · Dec 5"
5. `"Unnamed · " + created_at` date

Avatar fallback: photo → initials from name → an icon colored by tag.

## Search

A single search box matches name, description, met_place, notes, tag names, link values and all field values. At this scale a `LIKE` query over a joined view is fast enough. Switch to SQLite FTS5 only if it gets slow (check FTS5 is compiled into expo-sqlite before relying on it).

Filter chips: tag, "has reminder", "due/overdue", "met in last 30 days", "no name".
