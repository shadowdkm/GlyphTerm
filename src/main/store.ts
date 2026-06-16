import { app } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { PersistedState } from '../shared/ipc'

const EMPTY: PersistedState = { tabs: [], iconsByPath: {}, recentDirs: [] }

function file(): string {
  return join(app.getPath('userData'), 'glyphterm-state.json')
}

/** Reads persisted state; returns an empty state on first run or any read error. */
export function loadState(): PersistedState {
  try {
    const raw = readFileSync(file(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<PersistedState>
    return {
      tabs: Array.isArray(parsed.tabs) ? parsed.tabs : [],
      iconsByPath: parsed.iconsByPath ?? {},
      recentDirs: Array.isArray(parsed.recentDirs) ? parsed.recentDirs : []
    }
  } catch {
    return EMPTY
  }
}

export function saveState(state: PersistedState): void {
  try {
    writeFileSync(file(), JSON.stringify(state, null, 2), 'utf-8')
  } catch (err) {
    console.error('Failed to persist state:', err)
  }
}
