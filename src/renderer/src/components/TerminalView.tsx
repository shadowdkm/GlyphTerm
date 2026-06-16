import { useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { TerminalStatus } from '@shared/ipc'

interface Props {
  id: string
  cwd: string
  active: boolean
  onStatus: (id: string, status: TerminalStatus) => void
}

/** Idle delay before classifying a quiet terminal. */
const IDLE_MS = 600

/**
 * Owns one xterm.js instance bound to the PTY of matching `id`. The instance
 * is created once and kept mounted (toggled via CSS) so scrollback and the
 * underlying shell survive tab switches.
 */
export default function TerminalView({
  id,
  cwd,
  active,
  onStatus
}: Props): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  // Keep the latest callback without re-running the one-time setup effect.
  const onStatusRef = useRef(onStatus)
  onStatusRef.current = onStatus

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
    fit.fit()

    termRef.current = term
    fitRef.current = fit

    window.glyph.createTerminal(id, { cwd, cols: term.cols, rows: term.rows })

    // User keystrokes -> PTY.
    const inputSub = term.onData((data) => window.glyph.write(id, data))

    const paste = async () => {
      const text = await window.glyph.readClipboardText()
      if (text) term.paste(text)
    }
    const copySelection = () => {
      const sel = term.getSelection()
      if (sel) window.glyph.writeClipboardText(sel)
    }

    // Windows-Terminal-style clipboard shortcuts. Electron has no edit-menu
    // roles wired, so the default Ctrl+V never reaches xterm — handle it here.
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown' || !e.ctrlKey) return true
      const key = e.key.toLowerCase()
      if (key === 'v') {
        void paste()
        return false
      }
      if (key === 'c') {
        // Copy only when there's a selection; otherwise let Ctrl+C interrupt.
        if (term.hasSelection()) {
          copySelection()
          return false
        }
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
    let idleTimer: ReturnType<typeof setTimeout> | undefined

    const markTui = (): void => {
      if (everTui) return
      everTui = true
      // Steady cursor inside TUIs — a blinking block over their own UI is
      // distracting (Codex especially). Plain shells keep the blink.
      term.options.cursorBlink = false
    }
    const classifyQuiet = (): void => {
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
        classifyQuiet()
      }
      scheduleClassify()
    })

    // PTY output -> this terminal (filtered by id).
    const offData = window.glyph.onData((e) => {
      if (e.id !== id) return
      term.write(e.data)
      if (TUI_ENTER_RE.test(e.data)) markTui()
      onStatusRef.current(id, everTui ? 'running' : 'plain')
      scheduleClassify()
    })
    const offExit = window.glyph.onExit((e) => {
      if (e.id !== id) return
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
      ref={containerRef}
      className="terminal-view"
      style={{ display: active ? 'block' : 'none' }}
    />
  )
}
