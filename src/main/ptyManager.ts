import * as pty from '@homebridge/node-pty-prebuilt-multiarch'
import os from 'os'
import { WebContents } from 'electron'
import { CreateTerminalOptions, IpcEvent } from '../shared/ipc'

const DEFAULT_SHELL =
  process.platform === 'win32' ? 'powershell.exe' : process.env.SHELL || 'bash'

/**
 * Owns the lifecycle of every node-pty process. Each terminal is keyed by an
 * id supplied by the renderer so both sides agree on addressing. Output is
 * streamed back to the renderer that created it.
 */
export class PtyManager {
  private terminals = new Map<string, pty.IPty>()

  constructor(private sender: WebContents) {}

  create(id: string, opts: CreateTerminalOptions = {}): void {
    if (this.terminals.has(id)) return

    const proc = pty.spawn(opts.shell || DEFAULT_SHELL, [], {
      name: 'xterm-color',
      cols: opts.cols ?? 80,
      rows: opts.rows ?? 24,
      cwd: opts.cwd || os.homedir(),
      env: process.env as Record<string, string>,
      // ConPTY is required for correct rendering of full-screen TUIs like
      // Claude Code (winpty mangles screen-clear/redraw sequences). node-pty
      // only forks its console-list agent on kill(); that agent can throw
      // "AttachConsole failed" under Electron's GUI process, but kill() has a
      // 5s timeout fallback and kills the shell synchronously regardless, so
      // the throw is harmless (it only skips orphan-child cleanup).
      useConpty: true
    })

    proc.onData((data) => {
      if (!this.sender.isDestroyed()) {
        this.sender.send(IpcEvent.TerminalData, { id, data })
      }
    })

    proc.onExit(({ exitCode }) => {
      this.terminals.delete(id)
      if (!this.sender.isDestroyed()) {
        this.sender.send(IpcEvent.TerminalExit, { id, exitCode })
      }
    })

    this.terminals.set(id, proc)
  }

  write(id: string, data: string): void {
    this.terminals.get(id)?.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    // node-pty throws if cols/rows are 0; guard against early resizes.
    if (cols > 0 && rows > 0) {
      this.terminals.get(id)?.resize(cols, rows)
    }
  }

  kill(id: string): void {
    this.terminals.get(id)?.kill()
    this.terminals.delete(id)
  }

  disposeAll(): void {
    for (const proc of this.terminals.values()) {
      proc.kill()
    }
    this.terminals.clear()
  }
}
