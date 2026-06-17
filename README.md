# GlyphTerm

A pretty Windows terminal multiplexer for juggling multiple CLI sessions — built for AI coding agents like **Claude Code** and **Codex**, but great for any shell. Left-side tabs you label with emoji or images, live status badges, session restore, and a Windows Explorer "Open here" integration.

![GlyphTerm main window](screenshots/Screenshot_3.png)

## Features

- **Vertical icon tabs** — tabs live on the left edge, each labeled with an emoji, a short label, or a custom image so you can tell sessions apart at a glance.

- **Emoji & image picker** — right-click a tab → *Set icon / emoji*: pick from ~120 emoji, paste an image URL, paste an image from the clipboard, or drag-and-drop an image file.
  
  ![Icon picker](screenshots/Screenshot_4.png)

- **Rename tabs** — double-click a tab or use the right-click menu.

- **Compact mode** — collapse the strip to icons only (toggle at the bottom, or *View → Toggle Tab Names* / `Ctrl+B`).

- **Live status badges** — for full-screen tools (Claude Code, Codex, vim…): a spinning ring while running, a yellow `!` when waiting for input, a green `✓` when done. Plain shells show no badge.

- **Session restore** — tabs, icons, names, and working directories are remembered and reopened on next launch (like Chrome).

- **SSH reconnect memory** — if a tab ran `ssh …`, GlyphTerm remembers it and, on restore, shows a one-click *Reconnect* banner (status badges still work for Claude/Codex running remotely, since they're detected from the terminal stream).

- **Close protection** — the window's close button never quits outright; it asks whether to close the current tab or close everything.

- **Recent directories** — *File → Recent Directories* reopens a terminal in any folder you've used recently.

- **Explorer integration** — *Tools → Explorer integration* adds a right-click "Open in GlyphTerm" entry to folders.

- **Copy / paste** — `Ctrl+V` and right-click paste, `Ctrl+C` copies a selection (otherwise passes through as interrupt).

- **Real ConPTY backend** — full-screen TUIs render correctly, with steady (non-blinking) cursor while a TUI is active.

## Install

Grab the latest build from `release/` (after running the build, or from a release):

- **`GlyphTerm Setup <version>.exe`** — installer (per-user, no admin required; lets you choose the install location).
- **`win-unpacked/GlyphTerm.exe`** — portable; runs without installing.

## Development

Requires Node.js and Windows.

```sh
npm install        # if a clean install fails on the native PTY module, see CLAUDE.md
npm run dev        # launch with hot-reload
npm run typecheck  # type-check main, preload, and renderer
```

## Build a release

```sh
npm run dist       # build + NSIS installer -> release/
npm run dist:dir   # build + unpacked app only (faster, no installer)
```

## Tech stack

Electron 29 · React 18 · TypeScript · [electron-vite](https://electron-vite.org/) · [xterm.js](https://xtermjs.org/) · ConPTY via [`@homebridge/node-pty-prebuilt-multiarch`](https://github.com/homebridge/node-pty-prebuilt-multiarch).

The main process owns the PTYs and persistence; a context-isolated preload bridge exposes a typed API to the React renderer. See [`CLAUDE.md`](CLAUDE.md) for architecture details and the Windows toolchain notes (why Electron is pinned to 29, how the native PTY binary is sourced without a compiler, etc.).

## License

MIT
