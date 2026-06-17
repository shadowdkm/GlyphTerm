import { app, shell, BrowserWindow, ipcMain, clipboard } from 'electron'
import { join } from 'path'
import { existsSync, statSync } from 'fs'
import { PtyManager } from './ptyManager'
import { loadState, saveState } from './store'
import { buildAppMenu } from './menu'
import {
  isExplorerIntegrationEnabled,
  enableExplorerIntegration,
  disableExplorerIntegration
} from './explorer'
import { CreateTerminalOptions, IpcChannel, IpcEvent, PersistedState } from '../shared/ipc'

let mainWindow: BrowserWindow | null = null
let ptyManager: PtyManager | null = null
/** Set true only via the guarded quit path so the window X can't close all. */
let allowClose = false
/** Current state reflected in the dynamic application menu. */
let recentDirs: string[] = []
let explorerEnabled = false

function refreshMenu(): void {
  if (!mainWindow) return
  buildAppMenu(mainWindow, {
    explorerEnabled,
    recentDirs,
    onOpenRecent: openPath,
    onSetExplorer: (enabled) => {
      if (enabled) enableExplorerIntegration()
      else disableExplorerIntegration()
      explorerEnabled = enabled
      refreshMenu()
    }
  })
}

/** Extracts a directory path passed by the Explorer context menu (the last
 * argv entry that is an existing directory). */
function directoryFromArgv(argv: string[]): string | null {
  for (let i = argv.length - 1; i >= 0; i--) {
    const arg = argv[i]
    if (arg && !arg.startsWith('-') && existsSync(arg)) {
      try {
        if (statSync(arg).isDirectory()) return arg
      } catch {
        /* ignore */
      }
    }
  }
  return null
}

function openPath(dir: string): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
  mainWindow.webContents.send(IpcEvent.OpenPath, dir)
}

function quit(): void {
  allowClose = true
  mainWindow?.close()
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 640,
    minHeight: 400,
    show: false,
    backgroundColor: '#1e1e2e',
    title: 'GlyphTerm',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  ptyManager = new PtyManager(mainWindow.webContents)

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  // Close protection: the window's X never quits directly — ask the renderer.
  mainWindow.on('close', (e) => {
    if (allowClose) return
    e.preventDefault()
    mainWindow?.webContents.send(IpcEvent.AppCloseRequest)
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // electron-vite injects the dev server URL in development.
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // Open the launch directory (if any) once the renderer is ready.
  mainWindow.webContents.once('did-finish-load', () => {
    const dir = directoryFromArgv(process.argv)
    if (dir) openPath(dir)
  })
}

function registerIpc(): void {
  ipcMain.on(
    IpcChannel.TerminalCreate,
    (_e, id: string, opts: CreateTerminalOptions) => ptyManager?.create(id, opts)
  )
  ipcMain.on(IpcChannel.TerminalWrite, (_e, id: string, data: string) =>
    ptyManager?.write(id, data)
  )
  ipcMain.on(
    IpcChannel.TerminalResize,
    (_e, id: string, cols: number, rows: number) =>
      ptyManager?.resize(id, cols, rows)
  )
  ipcMain.on(IpcChannel.TerminalKill, (_e, id: string) => ptyManager?.kill(id))

  ipcMain.handle(IpcChannel.ClipboardReadImage, () => {
    const img = clipboard.readImage()
    return img.isEmpty() ? null : img.toDataURL()
  })

  ipcMain.handle(IpcChannel.ClipboardReadText, () => clipboard.readText())
  ipcMain.on(IpcChannel.ClipboardWriteText, (_e, text: string) =>
    clipboard.writeText(text)
  )

  ipcMain.handle(IpcChannel.StateLoad, () => loadState())
  ipcMain.on(IpcChannel.StateSave, (_e, state: PersistedState) =>
    saveState(state)
  )
  // Synchronous save used right before quit so nothing is lost to the debounce.
  ipcMain.handle(IpcChannel.StateSaveNow, (_e, state: PersistedState) =>
    saveState(state)
  )

  ipcMain.on(IpcChannel.AppQuit, () => quit())

  ipcMain.handle(IpcChannel.ExplorerIntegrationGet, () =>
    isExplorerIntegrationEnabled()
  )
  ipcMain.handle(IpcChannel.ExplorerIntegrationSet, (_e, enabled: boolean) => {
    if (enabled) enableExplorerIntegration()
    else disableExplorerIntegration()
    explorerEnabled = enabled
    refreshMenu()
    return enabled
  })

  ipcMain.on(IpcChannel.RecentDirsUpdate, (_e, dirs: string[]) => {
    recentDirs = Array.isArray(dirs) ? dirs : []
    refreshMenu()
  })
}

// Single instance: a second launch (e.g. another Explorer click) routes its
// path to the running window instead of opening a new app.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_e, argv) => {
    const dir = directoryFromArgv(argv)
    if (dir) openPath(dir)
    else mainWindow?.focus()
  })

  app.whenReady().then(async () => {
    registerIpc()
    createWindow()
    explorerEnabled = await isExplorerIntegrationEnabled()
    refreshMenu()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  ptyManager?.disposeAll()
  if (process.platform !== 'darwin') app.quit()
})
