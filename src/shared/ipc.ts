/**
 * Shared contract between main and renderer. The PTY lives in the main
 * process; the renderer addresses each one by an opaque string `id`.
 */

export interface CreateTerminalOptions {
  /** Working directory for the shell. Defaults to the user's home dir. */
  cwd?: string
  /** Shell executable. Defaults to PowerShell on Windows. */
  shell?: string
  cols?: number
  rows?: number
}

/** Renderer -> Main (invoke / send) */
export const IpcChannel = {
  TerminalCreate: 'terminal:create',
  TerminalWrite: 'terminal:write',
  TerminalResize: 'terminal:resize',
  TerminalKill: 'terminal:kill',
  /** invoke: returns a PNG data URL of the clipboard image, or null if none. */
  ClipboardReadImage: 'clipboard:read-image',
  /** invoke: returns the clipboard's plain text. */
  ClipboardReadText: 'clipboard:read-text',
  /** send: write plain text to the clipboard. */
  ClipboardWriteText: 'clipboard:write-text',
  /** invoke: returns the persisted PersistedState (or null on first run). */
  StateLoad: 'state:load',
  /** send: persist the full PersistedState to disk (debounced by renderer). */
  StateSave: 'state:save',
  /** invoke: persist immediately and resolve once written (used before quit). */
  StateSaveNow: 'state:save-now',
  /** send: allow the pending window close to proceed (quit the app). */
  AppQuit: 'app:quit',
  /** invoke: returns whether the Explorer "Open in GlyphTerm" menu is installed. */
  ExplorerIntegrationGet: 'app:explorer-get',
  /** invoke(boolean): install/remove the Explorer menu; returns the new state. */
  ExplorerIntegrationSet: 'app:explorer-set',
  /** send(string[]): latest recent-directory list, for the File menu. */
  RecentDirsUpdate: 'app:recent-dirs'
} as const

/** A remembered icon, keyed by working directory in PersistedState.iconsByPath. */
export interface IconRef {
  glyph?: string
  image?: string
}

export interface PersistedTab {
  glyph: string
  image?: string
  title: string
  cwd: string
  /** Last `ssh …` command run in this tab, suggested for reconnect on restore. */
  reconnect?: string
}

export interface PersistedState {
  tabs: PersistedTab[]
  /** Working directory -> last icon used there, applied to future terminals. */
  iconsByPath: Record<string, IconRef>
  /** Most-recently-used working directories, newest first. */
  recentDirs: string[]
}

/** Main -> Renderer (event) channels, suffixed per-terminal at emit time. */
export const IpcEvent = {
  /** payload: { id, data } */
  TerminalData: 'terminal:data',
  /** payload: { id, exitCode } */
  TerminalExit: 'terminal:exit',
  /** no payload: the user clicked the window's close button. */
  AppCloseRequest: 'app:close-request',
  /** payload: absolute directory path to open a new terminal in. */
  OpenPath: 'app:open-path',
  /** payload: MenuCommand — an application-menu action. */
  MenuCommand: 'app:menu-command'
} as const

export interface TerminalDataEvent {
  id: string
  data: string
}

export interface TerminalExitEvent {
  id: string
  exitCode: number
}

/**
 * Per-tab activity state, shown as a corner badge.
 * `plain` = an ordinary shell (no full-screen TUI) — no badge is shown.
 */
export type TerminalStatus = 'running' | 'idle' | 'waiting' | 'plain'

/** Application-menu actions routed to the renderer. */
export type MenuCommand =
  | 'new-tab'
  | 'close-tab'
  | 'close-all'
  | 'toggle-compact'
  | 'clear-recent'
