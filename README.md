# Tally — Worklog

> Your work, on the record.

A tiny **Manifest V3 browser extension** (Chrome & Edge) that lets an intern log
their work daily and review their impact at the end of the internship.

Everything stays **local** — no accounts, no servers, no network calls. All data
lives in `chrome.storage.local`.

## Features

- **Log tab** — Date, Task/project, My contribution, Stakeholders, Company goal
  (Revenue / Efficiency / Team success / AI dev / Automation / Other), Notes.
  A collapsible "Add praise, skills, or training" section for the special days.
- **Entries tab** — your entries as "impact cards", newest first. Filter chips
  (All / Praise / Skills / Training), full-text search, and per-card delete.
- **Export** — Markdown (grouped by date, for a review write-up) and JSON
  (full, re-importable backup). Import a JSON backup to restore.
- **Accessible** — keyboard friendly, visible focus states, ARIA tabs/labels.
- **Self-contained** — no external libraries, fonts, or CDNs.

## Install (Developer mode → Load unpacked)

**Edge**
1. Go to `edge://extensions`
2. Turn on **Developer mode** (bottom-left)
3. Click **Load unpacked** and select this `worklog/` folder

**Chrome**
1. Go to `chrome://extensions`
2. Turn on **Developer mode** (top-right)
3. Click **Load unpacked** and select this `worklog/` folder

After editing files, return to the extensions page and click **↻ reload** on the card.

## Project structure

```
worklog/
  manifest.json
  popup.html
  popup.css
  popup.js
  icons/  (16, 48, 128 px)
```

## Privacy

No data ever leaves your browser. The extension requests only the `storage`
permission and makes zero network requests.
