# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**iconicTerminal** is a Windows desktop terminal multiplexer application in the planning/design phase. It is designed to manage multiple CLI sessions (Claude Code, Codex, etc.) with a tab-based UI, emoji/icon tab labels, session persistence, and Windows Explorer context menu integration.

## Current State

Implemented and verified running (Electron + React + TypeScript via `electron-vite`):
- Embedded xterm.js terminals, one PTY per tab, left-side vertical tab strip (add/close/select).
- Per-tab icons: right-click a tab → context menu (Rename / Set icon-emoji / Close); double-click to rename. Icon picker offers a ~120-emoji palette plus custom images (paste URL, paste/Ctrl+V a clipboard image via native `clipboard.readImage()`, or drag-drop an image file). A tab icon is either a `glyph` (emoji/label) or an `image` (URL/data URL); `image` wins, with graceful fallback to `glyph` on load error (see `TabIcon`).
- Compact mode: a footer toggle collapses the strip to icons only.
- Persistence: tabs (glyph/image/title/cwd) and an icon-by-path memory are saved to disk and restored on launch.
- Copy/paste: Ctrl+V & right-click paste, Ctrl+C copies a selection (else passes through as interrupt), via Electron's native clipboard.
- Close protection: the window's X never quits outright — `main` intercepts `close` and asks the renderer (`CloseDialog`: close active tab / close all & quit / cancel). Session is restored on next launch via persistence.
- Status indicators: each tab shows a dot — running (green, pulsing) / waiting-for-input (amber) / idle (grey). Heuristic, see below.
- Explorer integration: a Tools-menu toggle installs/removes an "Open in GlyphTerm" right-click entry for folders (HKCU registry). Launching with a folder opens a tab there; a single-instance lock routes subsequent clicks to the running window.
- Application menu (`menu.ts`): File (New Tab/Close Tab/Close All & Quit), Edit (clipboard roles), View (toggle names, reload, devtools), Tools (Explorer toggle).

All spec features are now implemented. `spec.txt` remains the source of truth for intent.

### Status detection (TUI-gated, heuristic)

Status badges only appear for full-screen TUIs (Claude Code, Codex, vim, less…), never plain shells. Detection is two-pronged because not all TUIs use the alternate screen buffer:
- **alt-screen** apps (Claude Code, vim, less) — caught via `term.buffer.onBufferChange` (`everAlt`).
- **inline** TUIs (Codex renders inline via ratatui, no alt screen) — caught by scanning the PTY stream for `TUI_ENTER_RE` (alt-screen *or* synchronized-output `?2026h` escapes). PowerShell/cmd emit none of these, so plain shells stay unbadged.

Once a tab has hosted a TUI (`everTui`, sticky) it stays badged: streaming → `running` (spinning ring); quiet → `waiting` (`!`); an alt-screen app that returned to the shell → `idle`/done (`✓`). Inline TUIs can't signal "exited the tool" (no buffer change), so they show `waiting` when idle rather than `idle`. A never-TUI shell reports `plain` (no badge). The cursor also goes steady once `everTui` (blinking block over a TUI is distracting); plain shells keep the blink. Tunable via `IDLE_MS` and `TUI_ENTER_RE` in `TerminalView.tsx`.

### Explorer integration notes

`explorer.ts` writes via a generated `.reg` file imported with `reg import` (reliable quoting for the command value). In dev the launch command is `"electron.exe" "<appPath>" "%V"`; packaged it's `"<exe>" "%V"`. The dev command relies on a prior `npm run build` (it loads `out/renderer` when not started by the vite dev server). Keys live under `HKCU\Software\Classes\Directory\shell\GlyphTerm` (+ `\Background`).

## Commands

- `npm run dev` — launch the app with HMR (electron-vite dev server)
- `npm run build` — bundle main/preload/renderer into `out/`
- `npm run typecheck` — type-check both the node (main/preload) and web (renderer) tsconfigs
- `npm start` — preview a production build

## Toolchain Gotchas (important)

The PTY backend is native code and the local machine has **no MSVC C++ compiler**, so we cannot compile `node-pty`. The working setup, which future instances must preserve:

- **PTY package**: `@homebridge/node-pty-prebuilt-multiarch` (pinned `^0.13.1`) — ships precompiled binaries, no compiler needed. Do NOT switch back to plain `node-pty`.
- **Electron is pinned to `^29.x`** on purpose: the fork's newest prebuild is `electron-v121` (Electron 29). Bumping Electron past 29 means no prebuild exists → falls back to compiling → fails. Only bump Electron if the fork publishes a matching newer prebuild.
- **`useConpty: true`** in `ptyManager.ts` is required for correct rendering of full-screen TUIs (Claude Code, vim, etc.) — winpty mangles screen-clear/redraw sequences and leaves stale frames. Do NOT set `useConpty: false` to silence PTY logs — it regresses TUI rendering. (The earlier startup crash was StrictMode killing PTYs immediately at mount; that's fixed by removing StrictMode, not by switching backends.)
- **PTY agent patch (`scripts/patch-pty.cjs`)**: node-pty forks `conpty_console_list_agent.js` inside `kill()`; under Electron's GUI process its `getConsoleProcessList()` throws "AttachConsole failed", which crashed the forked agent, spammed stderr on every PTY kill, and destabilized the dev server (exit 9). The patch wraps that call in try/catch, falling back to the shell PID (same as node-pty's own 5s timeout fallback) — behavior unchanged, no crash. It's idempotent and runs automatically via `postinstall` + the `predev`/`prebuild`/`predist` hooks, so it survives reinstalls. If you ever bump the node-pty version, confirm the patch still applies (it warns if the target line moved).
  - **Dev-only HMR caveat:** each renderer hot-reload re-runs `TerminalView`'s setup effect, which kills + respawns every PTY. With the patch that's now quiet, but it can still briefly desync xterm mouse-mode against the fresh shell (stray `<…M` mouse-report chars leaking into a TUI's input). This is a dev artifact of repeated PTY kills — it doesn't occur in the packaged build (PTY and xterm live/die together); a clean app restart clears it.
- **Node 25 install quirk**: `npm install` runs the fork's install script, which crashes on Node 25 (spawn EINVAL). If a clean install fails, run `npm install --ignore-scripts`, then manually: (1) `node node_modules/electron/install.js` to fetch the Electron runtime, and (2) inside `node_modules/@homebridge/node-pty-prebuilt-multiarch`, run prebuild-install targeting electron: `node ../../prebuild-install/bin.js --runtime=electron --target=<electron version> --arch=x64 --platform=win32`.

## Project Layout

```
src/
├── main/        # Electron main process
│   ├── index.ts        # window, IPC, app lifecycle, close protection, single-instance, argv path
│   ├── ptyManager.ts   # spawns/owns node-pty processes, streams output to renderer
│   ├── store.ts        # JSON persistence (userData/glyphterm-state.json)
│   ├── menu.ts         # application menu (File/Edit/View/Tools) -> MenuCommand IPC
│   └── explorer.ts     # Windows Explorer "Open in GlyphTerm" registry integration
├── preload/     # contextIsolated bridge — exposes window.glyph (typed in index.d.ts)
├── shared/      # ipc.ts — IPC channels + payload/persistence/status types shared by main & renderer
└── renderer/    # React UI (root: src/renderer, entry: src/renderer/src/main.tsx)
    └── src/
        ├── App.tsx              # tab state, load/restore + debounced save, icon-by-path, statuses, events
        ├── types.ts             # Tab model (glyph, image?, title, cwd)
        └── components/
            ├── TabStrip.tsx        # left vertical tab strip + context menu/picker orchestration + status dot
            ├── TabContextMenu.tsx  # right-click menu
            ├── EmojiPicker.tsx     # emoji palette + image URL/clipboard/drop input
            ├── TabIcon.tsx         # renders image-or-glyph with fallback
            ├── CloseDialog.tsx     # window-close confirmation modal
            └── TerminalView.tsx    # one xterm.js instance bound to a PTY by id + clipboard + status detection
```

### Persistence

- Renderer is the source of truth; it loads `PersistedState` once on mount (`window.glyph.loadState()`), then debounce-saves (400ms) on any change. `store.ts` just reads/writes JSON; a save gate (`loaded` flag) prevents the empty initial state from clobbering the file before load completes.
- **Flush before quit:** the 400ms debounce can lose a just-made change if the app is closed immediately (e.g. `ssh` then quit). Every quit path (the `CloseDialog` "quit" button and the File → Close All & Quit menu, which routes through the renderer via the `close-all` MenuCommand) calls `flushAndQuit()` → `window.glyph.flushState()` (the `StateSaveNow` invoke, which `writeFileSync`s and resolves) **before** `window.glyph.quit()`. So nothing is lost.
- Restored tabs get fresh `crypto.randomUUID()` ids and re-spawn PTYs in their saved `cwd` (shell scrollback is not restored — can't be).
- `iconsByPath` maps a working directory to the last icon used there; `addTab(cwd)` applies a remembered icon to new terminals in a known path.
- `recentDirs` (newest-first, deduped, capped at 10) is persisted and pushed to the main process (`updateRecentDirs` → `RecentDirsUpdate`) so the **File → Recent Directories** submenu stays in sync; clicking an entry sends `OpenPath` → opens a tab there. The menu is rebuilt dynamically via `refreshMenu()` in `index.ts` whenever recent dirs or the Explorer-integration state change.
- **SSH reconnect memory:** `TerminalView` reconstructs the typed input line (handling backspace / Ctrl+C-U) and, when it sees an `ssh …` command, reports it up (`onDetectReconnect`) to be stored on the tab (`reconnect`) and persisted. On restore, tabs with a `reconnect` command show a one-click "Reconnect" banner (`suggestReconnect`) instead of auto-running it — avoids blocking on auth prompts. Works for remote Claude/Codex because status badges are detected from the terminal byte stream, which is transport-agnostic.

### Architecture notes

- One PTY per tab, keyed by a renderer-generated `crypto.randomUUID()` `id`. Main and renderer agree on that id for all IPC.
- `TerminalView` instances stay mounted across tab switches (toggled with CSS `display`) so shell state and scrollback survive. Each owns its xterm instance, creates its PTY on mount, and disposes/kills it on unmount.
- `window.glyph.onData` broadcasts ALL terminals' output to every renderer subscriber; each `TerminalView` filters by `id`. Keep this in mind when adding terminals.
- xterm must be re-`fit()`ed when a hidden tab becomes visible (a `display:none` container measures as 0); `TerminalView` does this in an `active`-keyed effect plus a `ResizeObserver`.
- **Renderer:** the **WebGL** addon (`@xterm/addon-webgl`), attached *lazily on a tab's first activation* — never at mount, because inactive tabs are `display:none` (0×0) and creating a GPU renderer on a 0-size container froze the display. WebGL (not Canvas) because its `onContextLoss` disposes the addon → xterm falls back to the DOM renderer instead of freezing under heavy output / GPU context loss. The active-effect also calls `term.refresh()` on each activation to repaint cleanly after a hidden→shown toggle. This is the safe version of the earlier freeze-prone Canvas/eager-WebGL attempts.
- **Clipboard:** Paste is wired ONLY via the Edit menu's `paste` role (one reliable Ctrl+V for both input fields and the focused xterm). Do NOT also handle Ctrl+V in `TerminalView` — that double-pastes. Copy is handled in `TerminalView` (Ctrl+C on a selection, or right-click) because a menu `copy` role grabs the empty DOM selection (xterm keeps its own selection model) and would clobber the clipboard. `cut`/`selectAll` roles are intentionally omitted so Ctrl+X/Ctrl+A reach terminal apps (nano, readline, tmux).
- **Mouse:** tracking stays ENABLED so TUIs get wheel-scroll and clicks, but `TerminalView` drops mouse-**motion** reports from input (`dropMouseMotion` on the SGR report `\x1b[<Cb;…M`: motion bit `0x20` set and not wheel `0x40`). Motion reports fire on every mouse-move and were the `<…M` flood that leaked into a (possibly remote) app's input when a TUI left mouse mode stuck on; clicks and wheel pass through. As a backstop for the rarer stuck click/wheel, mouse modes (`?1000/1002/1003/1006/1015l`) are reset on spawn, on alt-screen→shell handover, on process exit, and when the terminal goes idle back at a Windows shell prompt (`SHELL_PROMPT_RE`) with `mouseOn` still set. (Earlier we tried fully stripping mouse-mode enables from output — that stopped leaks but also killed scroll, so it was reverted to this motion-only approach.)

## Key Requirements (from spec.txt)

- **Tab UI**: Tabs on the left side of the window (vertical tab strip)
- **Terminal behavior**: Identical to Windows Terminal (PTY support, shell compatibility)
- **Emoji/icon tabs**: User-selectable emoji or icon per tab for visual identification
- **Path-to-icon memory**: Icon assignments persisted per working directory path
- **Recent paths**: Reopen terminals by path name or remembered icon
- **Close protection**: Close button never closes all tabs; prompts per-tab close; "close all" only via menu
- **Session restore**: All running sessions saved and resumable on next launch (like Chrome tabs)
- **Status indicators**: Tab icons reflect terminal state — running / done / waiting for input
- **Explorer integration**: Right-click context menu entry "Open terminal in iconicTerminal"

## Technology Stack (chosen)

**Electron 29 + React 18 + TypeScript**, bundled by `electron-vite`. Terminal rendering via `@xterm/xterm` + `@xterm/addon-fit`; PTY via `@homebridge/node-pty-prebuilt-multiarch`. See **Toolchain Gotchas** above for why these versions are pinned.

Planned but not yet present: a `native/` layer for the Windows Explorer context menu (registry) and a persistence layer for icon→path mappings, recent paths, and session snapshots.

## Implementation Phases

1. ✅ **Scaffold**: Project setup, window, single embedded terminal (xterm.js + node-pty)
2. ✅ **Tabs**: Left-side vertical tab strip, add/close tabs, tab state management
3. **Icons**: Emoji picker per tab, path→icon persistence
4. **Session restore**: Serialize open sessions on close, restore on launch
5. **Close protection**: Intercept window close, prompt, save sessions
6. **Status indicators**: Parse terminal output to detect running/done/waiting states
7. **Explorer integration**: Registry-based context menu, launch with path argument
8. **Polish**: Theming, keyboard shortcuts, search recent paths
