import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import os from 'os'
import {
  CreateTerminalOptions,
  IpcChannel,
  IpcEvent,
  MenuCommand,
  PersistedState,
  TerminalDataEvent,
  TerminalExitEvent
} from '../shared/ipc'

/**
 * Typed, contextIsolated bridge. The renderer never touches ipcRenderer
 * directly — it goes through `window.glyph`.
 */
const api = {
  createTerminal(id: string, opts: CreateTerminalOptions = {}): void {
    ipcRenderer.send(IpcChannel.TerminalCreate, id, opts)
  },
  write(id: string, data: string): void {
    ipcRenderer.send(IpcChannel.TerminalWrite, id, data)
  },
  resize(id: string, cols: number, rows: number): void {
    ipcRenderer.send(IpcChannel.TerminalResize, id, cols, rows)
  },
  kill(id: string): void {
    ipcRenderer.send(IpcChannel.TerminalKill, id)
  },

  /** Read an image from the OS clipboard as a PNG data URL (null if none). */
  readClipboardImage(): Promise<string | null> {
    return ipcRenderer.invoke(IpcChannel.ClipboardReadImage)
  },
  readClipboardText(): Promise<string> {
    return ipcRenderer.invoke(IpcChannel.ClipboardReadText)
  },
  writeClipboardText(text: string): void {
    ipcRenderer.send(IpcChannel.ClipboardWriteText, text)
  },

  /** The user's home directory — used as the default working directory. */
  homeDir: os.homedir(),

  loadState(): Promise<PersistedState> {
    return ipcRenderer.invoke(IpcChannel.StateLoad)
  },
  saveState(state: PersistedState): void {
    ipcRenderer.send(IpcChannel.StateSave, state)
  },
  /** Persist immediately; resolves once the file is written. */
  flushState(state: PersistedState): Promise<void> {
    return ipcRenderer.invoke(IpcChannel.StateSaveNow, state)
  },

  /** Allow the pending window close to proceed (quit the app). */
  quit(): void {
    ipcRenderer.send(IpcChannel.AppQuit)
  },
  getExplorerIntegration(): Promise<boolean> {
    return ipcRenderer.invoke(IpcChannel.ExplorerIntegrationGet)
  },
  setExplorerIntegration(enabled: boolean): Promise<boolean> {
    return ipcRenderer.invoke(IpcChannel.ExplorerIntegrationSet, enabled)
  },
  /** Push the latest recent-directory list to the File menu. */
  updateRecentDirs(dirs: string[]): void {
    ipcRenderer.send(IpcChannel.RecentDirsUpdate, dirs)
  },

  /** The window close button was clicked — show the close dialog. */
  onCloseRequest(cb: () => void): () => void {
    const handler = (): void => cb()
    ipcRenderer.on(IpcEvent.AppCloseRequest, handler)
    return () => ipcRenderer.removeListener(IpcEvent.AppCloseRequest, handler)
  },
  /** A directory was opened via Explorer integration. */
  onOpenPath(cb: (dir: string) => void): () => void {
    const handler = (_e: IpcRendererEvent, dir: string): void => cb(dir)
    ipcRenderer.on(IpcEvent.OpenPath, handler)
    return () => ipcRenderer.removeListener(IpcEvent.OpenPath, handler)
  },
  /** An application-menu command was invoked. */
  onMenuCommand(cb: (cmd: MenuCommand) => void): () => void {
    const handler = (_e: IpcRendererEvent, cmd: MenuCommand): void => cb(cmd)
    ipcRenderer.on(IpcEvent.MenuCommand, handler)
    return () => ipcRenderer.removeListener(IpcEvent.MenuCommand, handler)
  },

  /** Subscribe to PTY output. Returns an unsubscribe function. */
  onData(cb: (e: TerminalDataEvent) => void): () => void {
    const handler = (_e: IpcRendererEvent, payload: TerminalDataEvent) =>
      cb(payload)
    ipcRenderer.on(IpcEvent.TerminalData, handler)
    return () => ipcRenderer.removeListener(IpcEvent.TerminalData, handler)
  },

  /** Subscribe to PTY exit. Returns an unsubscribe function. */
  onExit(cb: (e: TerminalExitEvent) => void): () => void {
    const handler = (_e: IpcRendererEvent, payload: TerminalExitEvent) =>
      cb(payload)
    ipcRenderer.on(IpcEvent.TerminalExit, handler)
    return () => ipcRenderer.removeListener(IpcEvent.TerminalExit, handler)
  }
}

contextBridge.exposeInMainWorld('glyph', api)

export type GlyphApi = typeof api
