# SwipeClean

A gamified Windows file cleaner. Point it at the folders that need taming, or at the whole
device or an entire drive, and SwipeClean deals the clutter it finds into a swipeable deck.
Swipe left (or press `ΓåÉ`) to mark for deletion, swipe right (or press `ΓåÆ`) to keep. Build combos,
earn XP, keep a daily streak, and watch the reclaimed space add up. Nothing is deleted while you
swipe: every mark waits for a final review and an explicit confirmation.

![SwipeClean welcome](docs/screenshots/welcome.png)

The UI is styled as a night-time stationery desk and card catalog: warm graphite surfaces, cream
index cards, ink stamps for **Marked** and **Kept**, a ledger-sheet summary with a **Reviewed**
seal, and lime highlighter as the single accent.

![SwipeClean deck](docs/screenshots/deck.png)

## How a scan works

1. **Set the rules.** Choose what to scan, filter by file type, size, or age, then pick where
   marked items go for this scan: the Recycle Bin or a ZIP archive.
2. **Swipe the deck.** Every card is scored from size, age, duplicates, and clutter clues. Folder
   packs stay together as all-or-nothing units. Left only **marks** an item; nothing leaves until
   you confirm.
3. **Review the marks.** When the deck runs out (or you press **End & review**), the final check
   lists everything marked for deletion and everything kept. Flip any decision, open the item in
   Explorer, then confirm. Nothing is removed before that confirmation.
4. **See the result.** The summary shows what actually happened, including any item Windows
   refused to remove, plus space reclaimed, best combo, XP earned, and where the archive landed.

![Final review](docs/screenshots/review.png)

## Unfinished scans resume

The queue, current card, and every decision are saved locally as you swipe. If the app is closed
mid-scan, reopening it offers to **Resume scan** or **Start fresh**. Resuming restores the deck
and the marks; starting fresh closes the old scan without touching a single file. Saved items
are re-validated against the disk when the scan is confirmed.

![Resume prompt](docs/screenshots/resume.png)

![Scan setup](docs/screenshots/setup.png)

## Scan scopes and filters

- **My folders**: any mix of up to 12 folders you pick.
- **Full device**: your standard user folders (Desktop, Documents, Downloads, Pictures, Music,
  Videos) on every fixed drive.
- **Entire drive**: a full drive walk with system locations skipped.
- **Filters**: file type, minimum size (10 MB through 5 GB), and last-touched age (30 days
  through 2+ years). Filters apply to folder packs too, but choosing a file type hides packs.
- **Deck order**: best match, largest first, oldest first, newest first, or name AΓÇôZ. Set it per
  scan alongside the filters.

Scans are bounded so they stay predictable: up to 40,000 files and 20,000 folders are walked,
and the top 300 candidates are dealt into the deck.

## Folder packs stay together

Game, app, and project folders are detected from marker files, executables, content folders, and
recognisable folder names. They appear as a single **folder pack** card with the file count and
combined size. A pack is one decision: every file inside stays or goes together. Individual files
inside a pack are never offered for separate deletion. Ordinary photo, document, and music folders
stay as individual files.

![Folder pack](docs/screenshots/bundle.png)

## Reviewed items are remembered

Decisions are written to a `.swipeclean/reviewed.json` ledger inside each selected folder (for
entire-drive scans, the ledger lives in the app's user-data folder). The next scan skips anything
you already judged, as long as its size and modified time still match. Changed files resurface so
you can look again. To forget a folder's history, close SwipeClean and delete its `.swipeclean`
subfolder.

## Discard destination, chosen every scan

- **Recycle Bin**: the safe default. On confirmation, marked files and folder packs go through
  `shell.trashItem`, so Windows can restore them.
- **ZIP archive**: on confirmation, marked items are packed into one `.zip`. Originals are deleted
  only after the archive finalises successfully. If sealing fails, the originals are left untouched.

Decisions are staged in the app until you confirm the final list. Backing out with **Keep
everything** discards the marks and leaves every file exactly where it was.

## Quick clean for temp files and caches

The **Quick clean** card on the welcome screen (and **Quick clean** on the summary) scans the
standard junk locations, lets you inspect and uncheck groups, then cleans what you confirm in
one pass:

- Windows and app **temp folders**
- **Browser caches** for Chrome, Edge, Brave, Vivaldi, and Firefox
- **Shader caches** for Direct3D, NVIDIA, AMD, and Intel
- **Crash dumps** and Windows Error Reporting queues
- **Windows internet cache**

Nothing is deleted until you confirm. Each group can be expanded to see the exact cache folders
and a sample of the files that would be removed; the **Open** buttons launch those folders in
Explorer so you can inspect them yourself. Uncheck any group you want to keep; shader caches and
launcher caches often belong to games you still play. Files that are in use, newer than an hour, or
changed since the scan are skipped rather than forced. Junk deletion is permanent and does not use
the Recycle Bin.

![Quick clean](docs/screenshots/autoclean.png)

Quick clean only touches the cache folders above. Documents, Downloads, pictures, app data,
passwords, cookies, browsing history, bookmarks, and system files are never included, and whole
folders are never removed; only individual files inside the known cache locations.

## Why it is safe

- **Deferred deletion.** Swiping never touches the disk. Left swipes are marks; nothing is moved
  or removed until you approve the final review list.
- **Scan-bound candidates.** Only items found in the current scan can be discarded.
- **Re-validated before the move.** File size and modified time, and folder-pack file count and
  size, are checked again at confirmation. Changed items are rejected and reported in the summary.
- **Sensitive locations skipped.** Windows, WindowsApps, Program Files, ProgramData, AppData
  roots, Recycle Bin folders, System Volume Information, recovery/installer staging folders,
  dot-folders, `node_modules`, junctions/symlinks, and known system files are never candidates.
- **Inspectable quick clean.** Cache groups can be opened in Explorer and individually unchecked,
  so game shader caches or browser caches you still need can be left alone.
- **Bounded work.** File, folder, and candidate limits keep memory and scan time predictable.
- **Local only.** No accounts, no telemetry, no network calls.

## Features

- Saved folder list plus full-device and entire-drive scopes
- Type, size, and age filters
- Deck ordering by best match, largest, oldest, newest, or name
- Recursive scan with live progress, cancellation, and a scored candidate deck
- Folder-pack detection with explicit all-or-nothing copy
- Deferred deletion with a final marked/kept review and confirmation step
- Resume prompt for unfinished scans, with the deck and marks restored
- Reviewed-item memory per folder
- Recycle Bin and ZIP discard destinations, picked per scan
- Quick clean with per-group checkboxes, folder inspection, and sample files
- Drag, keyboard, and button controls
- Thumbnails for images, videos, and documents
- Combo multiplier, XP, a slower level curve, level-up celebration, confetti, and synthesized
  sound effects
- Daily quest (10 files) and a daily cleanup streak
- Session summary with reclaimed space, best combo, XP, archive status, and failed deletions
- Light and dark themes, remembered between launches
- Interface zoom from the title bar slider, `Ctrl` + `+` / `-` / `0`, or a pinch / `Ctrl` + wheel

## Run it

```powershell
npm install
npm run dev       # Vite + Electron with hot reload
npm start         # production build, then launch Electron
```

## Build a Windows installer

```powershell
npm run dist      # NSIS installer in .\release
npm run dist:dir  # unpacked app in .\release\win-unpacked
```

The installer is written to `release\SwipeClean-Setup-<version>.exe`.

## Project layout

```
electron/main.cjs       window, scanner, scopes, packs, review ledger, staged sessions, ZIP IPC
electron/cleanup.cjs    junk discovery, cache scanning, and safe batch deletion
electron/preload.cjs    context-bridge API exposed to the renderer
src/App.tsx             app phases, scan requests, staged decisions, commit flow, resume prompt
src/components/         welcome, setup, scanning, deck, review, resume, sidebar, summary, overlays
src/lib/                formatting, level curve, storage, sound
src/styles.css          warm stationery / card-catalog visual system and tokens
scripts/make-icon.ps1   regenerates build/icon.ico and build/icon.png
```

## Notes

- The UI is designed for the 1240├ù840 default window and stays usable down to 1040├ù700.
- Profile, folders, scan settings, XP, and streak data are stored in `localStorage` on this
  machine. Unfinished scan state lives in `active-session.json` under the app's user-data folder.
- ZIP mode needs free space for both the archive and the originals until sealing completes.
- Sound can be muted from the sidebar footer.
