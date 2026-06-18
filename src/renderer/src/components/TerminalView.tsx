import { useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebglAddon } from '@xterm/addon-webgl'
import { TerminalStatus } from '@shared/ipc'

interface Props {
  id: string
  cwd: string
  active: boolean
  onStatus: (id: string, status: TerminalStatus) => void
  /** Called when an `ssh …` command is typed, so it can be remembered. */
  onDetectReconnect: (id: string, command: string) => void
  /** Non-null shows a "reconnect to <command>" banner over the terminal. */
  suggestReconnect: string | null
  onReconnect: () => void
  onDismissReconnect: () => void
}

/** Idle delay before classifying a quiet terminal. */
const IDLE_MS = 600

/** Output sequences that enable / disable mouse tracking. */
const MOUSE_ON_RE = /\x1b\[\?100[0-3]h/
const MOUSE_OFF_RE = /\x1b\[\?100[0-3]l/

/**
 * A Windows shell prompt: a drive path ending in `>` (e.g. `PS C:\Users\me>`,
 * `C:\Users\me>`). Deliberately specific so it won't match a TUI's own UI —
 * used to confirm we're back at the shell before clearing a stuck mouse mode.
 */
const SHELL_PROMPT_RE = /[A-Za-z]:\\[^\n]*>\s*$/

/**
 * Owns one xterm.js instance bound to the PTY of matching `id`. The instance
 * is created once and kept mounted (toggled via CSS) so scrollback and the
 * underlying shell survive tab switches.
 */
export default function TerminalView({
  id,
  cwd,
  active,
  onStatus,
  onDetectReconnect,
  suggestReconnect,
  onReconnect,
  onDismissReconnect
}: Props): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  // Keep the latest callbacks without re-running the one-time setup effect.
  const onStatusRef = useRef(onStatus)
  const onDetectRef = useRef(onDetectReconnect)
  onStatusRef.current = onStatus
  onDetectRef.current = onDetectReconnect

  // One-time setup: build the terminal, spawn the PTY, wire I/O.
  useEffect(() => {
    const term = new Terminal({
      fontFamily: 'Cascadia Code, Consolas, monospace',
      fontSize: 14,
      cursorBlink: true,
      theme: { background: '#1e1e2e', foreground: '#cdd6f4' }
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(containerRef.current!)

    // GPU renderer — composites each frame to one canvas, so rapid TUI redraws
    // (Codex/Claude Code) don't flicker like the default DOM renderer. Falls
    // back to the DOM renderer if WebGL is unavailable or its context is lost.
    try {
      const webgl = new WebglAddon()
      webgl.onContextLoss(() => webgl.dispose())
      term.loadAddon(webgl)
    } catch {
      /* no WebGL — xterm keeps its default DOM renderer */
    }

    fit.fit()

    termRef.current = term
    fitRef.current = fit

    // Disable every mouse-tracking mode. A TUI that exits or is killed without
    // resetting (Claude Code / Codex) can leave mouse reporting stuck on, which
    // leaks `<…M` reports into the next program's input. We reset on spawn, when
    // a TUI hands back to the shell, and on exit.
    const resetMouseModes = (): void =>
      term.write('\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?1015l')

    window.glyph.createTerminal(id, { cwd, cols: term.cols, rows: term.rows })
    resetMouseModes()

    // Detect `ssh …` commands to remember for reconnect-on-restore. Two
    // sources so we catch every way a command reaches the prompt:
    //  1) `lineBuf` — reconstructed from keystrokes; handles typing and paste
    //     (no echo-timing race), but not history recall (arrow keys aren't text).
    //  2) the on-screen line under the cursor — read when Enter is pressed;
    //     captures whatever is actually there (history recall, line edits…).
    const SSH_CMD = /^(ssh\s+\S.*?)\s*$/

    // Reconstruct the logical (unwrapped) line the cursor sits on.
    const readPromptLine = (): string => {
      const buf = term.buffer.active
      const parts: string[] = []
      for (let row = buf.baseY + buf.cursorY, guard = 0; row >= 0 && guard < 64; guard++, row--) {
        const line = buf.getLine(row)
        if (!line) break
        parts.unshift(line.translateToString(true))
        if (!line.isWrapped) break // reached the start of the logical line
      }
      return parts.join('')
    }

    let lineBuf = ''
    const detectSsh = (): void => {
      const typed = lineBuf.match(SSH_CMD)
      if (typed) {
        onDetectRef.current(id, typed[1])
        return
      }
      // Fall back to the screen (normal buffer only, so we don't match text
      // inside a TUI). Strip the shell prompt up to its last delimiter.
      if (term.buffer.active.type !== 'normal') return
      const afterPrompt = readPromptLine().replace(/^.*[>$#%❯»]\s+/u, '')
      const recalled = afterPrompt.match(SSH_CMD)
      if (recalled) onDetectRef.current(id, recalled[1])
    }

    const inputSub = term.onData((data) => {
      window.glyph.write(id, data)
      for (const ch of data) {
        if (ch === '\r' || ch === '\n') {
          detectSsh()
          lineBuf = ''
        } else if (ch === '\x7f' || ch === '\b') {
          lineBuf = lineBuf.slice(0, -1)
        } else if (ch === '\x03' || ch === '\x15') {
          lineBuf = '' // Ctrl+C / Ctrl+U abandon the line
        } else if (ch >= ' ') {
          lineBuf += ch
        }
      }
    })

    const paste = async () => {
      const text = await window.glyph.readClipboardText()
      if (text) term.paste(text)
    }
    const copySelection = () => {
      const sel = term.getSelection()
      if (sel) window.glyph.writeClipboardText(sel)
    }

    // Clipboard keys. NOTE: paste (Ctrl+V) is intentionally NOT handled here —
    // the Edit menu's Paste role already pastes into the focused xterm, and
    // handling it here too caused a double paste. We only handle copy: Ctrl+C
    // copies a selection (else falls through as the interrupt signal).
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown' || !e.ctrlKey) return true
      if (e.key.toLowerCase() === 'c' && term.hasSelection()) {
        copySelection()
        return false
      }
      return true
    })

    // Right-click: copy a selection if present, else paste (like Windows Terminal).
    const onContextMenu = () => {
      if (term.hasSelection()) {
        copySelection()
        term.clearSelection()
      } else {
        void paste()
      }
    }
    containerRef.current!.addEventListener('contextmenu', onContextMenu)

    // Status only applies to full-screen TUIs (Claude Code, Codex, vim…), not
    // plain shells (which show no badge). We detect a TUI two ways, since not
    // all of them use the alternate screen buffer:
    //   - alt-screen enter (Claude Code, vim, less) -> via onBufferChange
    //   - synchronized-output / alt-screen escapes in the stream (Codex, which
    //     renders inline via ratatui) -> TUI_ENTER_RE
    // PowerShell/cmd emit neither, so plain shells stay unbadged. Once a tab
    // has hosted a TUI it stays badged: streaming -> running, quiet -> waiting
    // (for input), and (for alt-screen apps) back at the shell -> idle (done).
    const TUI_ENTER_RE =
      // eslint-disable-next-line no-control-regex
      /\x1b\[\?(?:1049|1047|47|2026)h/
    let everTui = false
    let everAlt = false
    let mouseOn = false // mouse tracking currently enabled (tracked from output)
    let idleTimer: ReturnType<typeof setTimeout> | undefined

    const markTui = (): void => {
      if (everTui) return
      everTui = true
      // Steady cursor inside TUIs — a blinking block over their own UI is
      // distracting (Codex especially). Plain shells keep the blink.
      term.options.cursorBlink = false
    }
    const classifyQuiet = (): void => {
      // Safety net for inline TUIs (Codex) that don't switch buffers: if the
      // terminal is quiet, back at a real shell prompt, but mouse tracking is
      // still on, an app left it stuck — clear it so mouse moves don't leak
      // `<…M` reports into the next command.
      if (mouseOn && term.buffer.active.type === 'normal') {
        if (SHELL_PROMPT_RE.test(readPromptLine())) {
          resetMouseModes()
          mouseOn = false
        }
      }
      if (!everTui) {
        onStatusRef.current(id, 'plain')
        return
      }
      const inAlt = term.buffer.active.type === 'alternate'
      // alt app open & idle, or inline TUI idle -> waiting; alt app that
      // returned to the shell -> done.
      onStatusRef.current(id, !inAlt && everAlt ? 'idle' : 'waiting')
    }
    const scheduleClassify = (): void => {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(classifyQuiet, IDLE_MS)
    }

    const bufSub = term.buffer.onBufferChange(() => {
      if (term.buffer.active.type === 'alternate') {
        everAlt = true
        markTui()
        onStatusRef.current(id, 'running')
      } else {
        // An alt-screen TUI just returned to the shell — clear any mouse
        // tracking it left enabled.
        if (everAlt) {
          resetMouseModes()
          mouseOn = false
        }
        classifyQuiet()
      }
      scheduleClassify()
    })

    // PTY output -> this terminal (filtered by id).
    const offData = window.glyph.onData((e) => {
      if (e.id !== id) return
      term.write(e.data)
      if (TUI_ENTER_RE.test(e.data)) markTui()
      if (MOUSE_ON_RE.test(e.data)) mouseOn = true
      else if (MOUSE_OFF_RE.test(e.data)) mouseOn = false
      onStatusRef.current(id, everTui ? 'running' : 'plain')
      scheduleClassify()
    })
    const offExit = window.glyph.onExit((e) => {
      if (e.id !== id) return
      resetMouseModes()
      mouseOn = false
      term.write('\r\n\x1b[90m[process exited]\x1b[0m\r\n')
      clearTimeout(idleTimer)
      onStatusRef.current(id, everTui ? 'idle' : 'plain')
    })

    return () => {
      inputSub.dispose()
      offData()
      offExit()
      bufSub.dispose()
      clearTimeout(idleTimer)
      containerRef.current?.removeEventListener('contextmenu', onContextMenu)
      window.glyph.kill(id)
      term.dispose()
    }
    // cwd is fixed for a tab's lifetime, so this still runs once per terminal.
  }, [id, cwd])

  // Refit + focus whenever this tab becomes visible, and on container resize.
  useEffect(() => {
    if (!active) return

    const refit = () => {
      const term = termRef.current
      const fit = fitRef.current
      if (!term || !fit) return
      fit.fit()
      window.glyph.resize(id, term.cols, term.rows)
    }

    refit()
    termRef.current?.focus()

    const observer = new ResizeObserver(refit)
    if (containerRef.current) observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [active, id])

  return (
    <div
      className="terminal-view"
      style={{ display: active ? 'block' : 'none' }}
    >
      {suggestReconnect && (
        <div className="reconnect-banner">
          <span className="reconnect-banner__text">
            Reconnect: <code>{suggestReconnect}</code>
          </span>
          <button
            className="reconnect-banner__btn"
            onClick={() => {
              onReconnect()
              // Return focus to the terminal so the user can type the ssh
              // password immediately (the button click stole focus).
              termRef.current?.focus()
            }}
          >
            Reconnect
          </button>
          <button
            className="reconnect-banner__dismiss"
            aria-label="Dismiss"
            onClick={() => {
              onDismissReconnect()
              termRef.current?.focus()
            }}
          >
            ×
          </button>
        </div>
      )}
      <div ref={containerRef} className="terminal-view__term" />
    </div>
  )
}
