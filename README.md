# SwipeClean

A gamified Windows file cleaner. Pick the folders you want to tame, and SwipeClean surfaces the
clutter it finds as a Tinder-style deck. Swipe left (or press `←`) to send a file to the Recycle
Bin, swipe right (or press `→`) to keep it. Build combos, earn XP, collect daily streaks, and
watch the reclaimed space add up.

![SwipeClean deck](docs/deck.png)

## Why it is safe

- **Files only.** SwipeClean never deletes folders, shortcuts, or system items.
- **Recycle Bin only.** Deleted files go through `shell.trashItem`, so Windows can restore them.
- **Scan-bound picks.** Only files found in the current sweep can be recycled.
- **Re-validated before the move.** Size and modified time are checked again before trashing, so
  a file that changed mid-sweep is rejected instead of removed.
- **Sensitive locations skipped.** Drive roots, Windows, Program Files, ProgramData, AppData
  roots, Recycle Bin folders, dot-folders, `node_modules`, and hidden/system files are ignored.
- **Bounded work.** Up to 40,000 files are inspected per sweep and the top 300 candidates are
  shown, keeping memory and scan times predictable.

## Features

- Folder picker with saved folder list
- Recursive scan with live progress, cancellation, and a scored candidate deck
- Drag, keyboard, and button controls for trash / keep
- Thumbnails for images, videos, and documents
- Combo multiplier, XP, levels, level-up celebration, confetti, and synthesized sound effects
- Daily quest (10 files) and a daily cleanup streak
- Session summary with reclaimed space, best combo, and XP earned
- Local-only profile storage; no accounts, no network calls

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
electron/main.cjs      window, scanner, safety checks, Recycle Bin IPC, thumbnails
electron/preload.cjs   context-bridge API exposed to the renderer
src/App.tsx            app phases, scoring, profile updates, toasts
src/components/        welcome, scanning, deck, sidebar, summary, overlays
src/lib/               formatting, storage, sound
src/styles.css         the whole dark-arcade visual system
scripts/make-icon.ps1  regenerates build/icon.ico and build/icon.png
```

## Notes

- The UI is designed for the 1240×840 default window and stays usable down to 1040×700.
- Profile, folders, XP, and streak data are stored in `localStorage` on this machine.
- Sound can be muted from the sidebar footer.
