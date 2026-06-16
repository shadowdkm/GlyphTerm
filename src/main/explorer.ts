import { app } from 'electron'
import { execFileSync, execFile } from 'child_process'
import { writeFileSync } from 'fs'
import { join } from 'path'
import os from 'os'

/**
 * Windows Explorer "Open in GlyphTerm" context-menu integration.
 *
 * Registers under HKCU (no admin needed) for both folders and folder
 * backgrounds. The launch command passes the clicked path as "%V"; in dev the
 * Electron binary needs the app entry path too, in production the packaged exe
 * is self-contained.
 */

const MENU_LABEL = 'Open in GlyphTerm'
const KEY_NAME = 'GlyphTerm'

// Right-click a folder, and right-click empty space inside a folder.
const ROOTS = [
  `HKEY_CURRENT_USER\\Software\\Classes\\Directory\\shell\\${KEY_NAME}`,
  `HKEY_CURRENT_USER\\Software\\Classes\\Directory\\Background\\shell\\${KEY_NAME}`
]

/** Escapes a string for use inside a .reg double-quoted value. */
function regEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function launchCommand(): string {
  const exe = process.execPath
  if (app.isPackaged) {
    return `"${exe}" "%V"`
  }
  // Dev: electron.exe <appPath> <folder>
  return `"${exe}" "${app.getAppPath()}" "%V"`
}

function runReg(content: string): void {
  const file = join(os.tmpdir(), `glyphterm-explorer-${process.pid}.reg`)
  writeFileSync(file, content, 'utf-8')
  execFileSync('reg', ['import', file], { stdio: 'ignore' })
}

export function isExplorerIntegrationEnabled(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile('reg', ['query', ROOTS[0]], (err) => resolve(!err))
  })
}

export function enableExplorerIntegration(): void {
  const exe = regEscape(process.execPath)
  const cmd = regEscape(launchCommand())
  const blocks = ROOTS.map(
    (root) =>
      `[${root}]\r\n@="${MENU_LABEL}"\r\n"Icon"="${exe}"\r\n\r\n` +
      `[${root}\\command]\r\n@="${cmd}"\r\n`
  )
  runReg(`Windows Registry Editor Version 5.00\r\n\r\n${blocks.join('\r\n')}`)
}

export function disableExplorerIntegration(): void {
  const blocks = ROOTS.map((root) => `[-${root}]\r\n`)
  runReg(`Windows Registry Editor Version 5.00\r\n\r\n${blocks.join('\r\n')}`)
}
