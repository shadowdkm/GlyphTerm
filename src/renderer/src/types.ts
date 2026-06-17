export interface Tab {
  id: string
  /** Emoji or short label shown in the left strip (fallback when no image). */
  glyph: string
  /** Optional custom icon: an http(s) URL or a data: URL. Takes precedence over glyph. */
  image?: string
  title: string
  /** Working directory the terminal was spawned in. */
  cwd: string
  /** Last `ssh …` command seen in this tab (remembered for reconnect). */
  reconnect?: string
  /** When true, show the "reconnect" suggestion banner (set on restore). */
  suggestReconnect?: boolean
}
