# 01 — Overview

## Problem

Phone contacts assume a name and a number. Lots of people worth remembering come with neither: "Blonde kid, UK Cruise". Storing them in phone contacts clutters it with nameless entries. Storing them in Obsidian works on paper, but on the phone it's too slow to open and Syncthing conflicts made it unreliable, so entries never got written.

Existing personal CRMs (Monica, Dex, Clay, Covve) lean professional and assume you know who someone is. None of them treat "a description and where I met them" as a complete entry.

## Users

One user: an extravert who talks to strangers and wants to remember them, and to keep up with the ones who become friends.

## Goals

1. **Add someone in under 5 seconds** from the moment you open the app.
2. **Remember people by description.** Physical traits, style, where and when you met, what you talked about.
3. **Reuse your own fields.** Create a field while editing a contact; it's then available on every contact.
4. **Keep in touch without it showing.** Interval reminders with random variation ±N days.
5. **Link to the rest of their life.** Phone contact, social profiles, photo.
6. **Never lose data.** One device and no sync, so backup is built in from day one.

## Non-goals

- Syncing across devices, a desktop or web client.
- Sales or CRM features: pipelines, deal stages, companies as first-class objects.
- Sharing, collaboration, accounts or login.
- iOS.
- Scraping social networks.

## Guiding principles

- **Nothing is required.** Every person needs only *something* to show in the list, and the app derives it (see [02](02-data-model.md#display-name-fallback)).
- **Opening the app is fast.** Cold start straight to the list; the add button reachable with your thumb.
- **Capture now, fill in later.** Quick-add takes a few fields; the detail page holds everything else.
- **Data is portable.** Export is human-readable (JSON + Markdown), so the data is never trapped.
