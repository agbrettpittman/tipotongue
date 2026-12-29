# 04 — Reminders

## Rule

"Remind me to contact this person every **N units**, give or take **J days**."

- Units: day, week, month.
- Default for new rules: every 1 month ± 5 days (configurable).
- Maximum variation: `J ≤ floor(0.4 × interval_in_days)`. This keeps consecutive dates from overlapping or bunching together. For "every 7 days" the cap is ±2.

## Picking the next date

```
base     = anchor_date + interval          // calendar-aware for months (Jan 31 + 1 month → Feb 28)
offset   = uniform random integer in [-J, +J]
next_due = max(base + offset, anchor_date + 1 day)
```

- **anchor_date** = the date of the most recent interaction with `counts_as_contact = 1`. With no interactions, it's the date the rule was created.
- The next date is **picked once and stored** in `reminder_rule.next_due`. It's only re-picked when:
  - a new contact interaction is logged (anchor moves),
  - the rule's interval or variation is edited,
  - the user taps "Re-roll" in the reminder editor.
- Logging a contact **early** (before it's due) resets the anchor too. If you ran into them on the 10th, the next reminder comes from the 10th.
- Deleting the most recent interaction recomputes the anchor from what's left and re-picks. Editing an interaction does the same, but only when it changes the most recent contact date, so fixing a note keeps the date and any snooze.

### Optional: avoid patterns

If `J ≥ 3`, also avoid landing on the same day of the month as the previous due date (re-pick up to 3 times). Cheap, and it handles the case you described: three months in a row landing on the 1st would be unlucky but possible.

## Snooze

Snooze sets `snoozed_until`. The person drops out of Due until then and comes back as "Today" on that date. The `next_due` date and the anchor are unchanged.

## Notifications: one daily digest

One notification per day at the digest time, only on days when something is due:

> **3 people to reach out to**
> Veronika · John · Blonde kid, UK Cruise (+1 overdue)

Tapping it opens the Due tab.

### Scheduling

`expo-notifications` can only fire notifications whose text was set in advance. It can't compute the list when the notification fires. So:

1. On every app open and after every change that affects reminders, cancel all scheduled digests.
2. Compute the due list for each of the next **30 days**, assuming nothing gets done. Overdue items carry forward to the next day.
3. Schedule one date-triggered notification per day that has at least one entry.

If you don't open the app for 30 days, the digests stop. To cover that, 8 one-off "Check who's due" notifications are scheduled weekly after the 30-day window (days 31, 38, …). Every open re-plans everything, so they only fire if the app goes unopened for a long stretch.

Android specifics:
- Android 13+ needs the `POST_NOTIFICATIONS` runtime permission. Ask the first time a reminder rule is created, not at first launch.
- Use inexact alarms. A digest arriving a few minutes late is fine, and it avoids the `SCHEDULE_EXACT_ALARM` permission.
- Scheduled notifications are lost on reboot unless re-registered. `expo-notifications` handles this. Verify on a real device during phase 1.

## Phase 2: one-off and yearly reminders

- One-off: "Ask how her surgery went" on a specific date.
- Yearly: birthday or anniversary (can be pulled from the linked phone contact).

Both go into the same digest and the same Due tab. Schema: a separate `one_off_reminder` table `(id, person_id, due_on, note, repeat_yearly, done_at)`.

## Tests

The scheduler is pure date math, so it gets unit tests with an injectable random number generator and clock:
- month-end handling (Jan 31 + 1 month),
- variation cap enforcement,
- `next_due` never on or before the anchor date,
- logging early moves the anchor,
- carrying overdue items forward into the 30-day digest plan.
