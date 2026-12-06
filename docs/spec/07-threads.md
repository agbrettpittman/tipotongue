# 07 — Threads

Working name: **Threads** (alternative: **Stories**; see [open questions](README.md#open-questions)).

Things going on in someone's life that you want to follow up on: a new job, a pregnancy, a move, an engagement, a surgery. A thread stays **open** while there's something to ask about, collects short updates each time you hear more, and is **closed** when it's resolved. One thread can involve several people: "Rachel & Gavin getting married" shows on both of their pages.

## Data model

### `thread`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | UUIDv7 |
| title | TEXT | "Getting married", "Interviewing at Google" |
| body | TEXT NULL | Markdown, same as Notes |
| status | TEXT | `open` \| `closed` |
| pinned | INTEGER | 0/1 |
| ask_after | TEXT NULL | Optional date: "ask how it went after Jun 14" |
| started_on | TEXT | Date; defaults to today |
| closed_on | TEXT NULL | Set when closed, cleared when reopened |
| updated_at | TEXT | Last edit or update; drives sort |

### `thread_person`
`(thread_id, person_id)`, many-to-many. The person you created it from is linked automatically. Others are added with a person picker (search, including nameless people by description). Deleting a person removes their links; a thread with no people left is deleted too.

### `thread_update` — the thread's own timeline
| Column | Type | Notes |
|---|---|---|
| id, thread_id | | |
| on_date | TEXT | Date |
| note | TEXT | "Date set for June 14, Lake Tahoe" |
| interaction_id | TEXT NULL | Set when the update was added while logging contact |

## Sorting

1. Open and pinned
2. Open, most recently updated first
3. Closed, most recently closed first

Closing a thread unpins it. Closed threads stay visible below the open ones in the same list.

## Screens

**Person page** gets tabs: **Details** (everything there today) · **Threads (n open)** · **Timeline**.

Threads tab:
- **+ New thread**: title, and optionally a note and an ask-after date. People: this person, plus "+ Add person".
- Each row shows the title, the other people in it as small avatars, the latest update and its date, and a pin icon. Closed rows are greyed out.
- Tap a row to open the thread: title, people, body, updates (newest first) with "+ Update", and Pin / Close / Reopen / Delete.

## Following up

Open threads are what to ask about, so they show up where you're about to talk to someone:
- **Due tab:** each row lists the person's open threads underneath ("Ask about: wedding, new job").
- **Log contact sheet:** lists open threads with a quick "+ update" and "close" on each, so "Asked about the wedding, it's on June 14" is one step.
- **Ask-after date:** once it has passed, the thread appears in the Due tab under its people even without a reminder rule, and counts in the daily digest ("Ask Rachel how the wedding went"). Adding an update or closing the thread clears it.

## Search and backup

Search matches thread titles, bodies and updates, returning the linked people. The three tables are added to the backup format; older backups without them still restore.
