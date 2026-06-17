import { Menu, MenuItemConstructorOptions, BrowserWindow } from 'electron'
import { IpcEvent, MenuCommand } from '../shared/ipc'

export interface MenuOptions {
  explorerEnabled: boolean
  recentDirs: string[]
  onOpenRecent: (dir: string) => void
  onSetExplorer: (enabled: boolean) => void
}

/** Builds (and installs) the application menu from the current app state. */
export function buildAppMenu(win: BrowserWindow, opts: MenuOptions): void {
  const send = (cmd: MenuCommand): void =>
    win.webContents.send(IpcEvent.MenuCommand, cmd)

  const recentSubmenu: MenuItemConstructorOptions[] = opts.recentDirs.length
    ? [
        ...opts.recentDirs.map((dir) => ({
          label: dir,
          click: () => opts.onOpenRecent(dir)
        })),
        { type: 'separator' as const },
        { label: 'Clear Recent', click: () => send('clear-recent') }
      ]
    : [{ label: '(no recent directories)', enabled: false }]

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => send('new-tab') },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => send('close-tab') },
        { type: 'separator' },
        { label: 'Recent Directories', submenu: recentSubmenu },
        { type: 'separator' },
        { label: 'Close All && Quit', click: () => send('close-all') }
      ]
    },
    {
      // Only Paste is wired as a menu role — it provides the single, reliable
      // Ctrl+V for both input fields and the terminal. Copy/Cut/SelectAll are
      // omitted on purpose: their Ctrl+C/X/A accelerators collide with terminal
      // control keys, and a menu Copy of an xterm selection grabs the (empty)
      // DOM selection and would clobber the clipboard. Terminal copy is handled
      // directly in TerminalView (Ctrl+C / right-click).
      label: 'Edit',
      submenu: [{ role: 'paste' }]
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Toggle Tab Names',
          accelerator: 'CmdOrCtrl+B',
          click: () => send('toggle-compact')
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Tools',
      submenu: [
        {
          label: 'Explorer "Open in GlyphTerm" integration',
          type: 'checkbox',
          checked: opts.explorerEnabled,
          click: (item) => opts.onSetExplorer(item.checked)
        }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
