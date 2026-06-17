import { useCallback, useEffect, useRef, useState } from 'react'
import { IconRef, TerminalStatus } from '@shared/ipc'
import { Tab } from './types'
import TabStrip from './components/TabStrip'
import TerminalView from './components/TerminalView'
import CloseDialog from './components/CloseDialog'

/** Default glyphs cycled through when a new tab has no remembered icon. */
const GLYPHS = ['🦊', '🐙', '🦉', '🐢', '🦋', '🐝', '🦀', '🐳']

/** Last path segment of a directory, used as a tab title. */
function basename(dir: string): string {
  return dir.split(/[\\/]/).filter(Boolean).pop() ?? dir
}

/** ssh option flags that consume the following token as their value. */
const SSH_VALUE_FLAGS = new Set([
  '-b', '-c', '-D', '-E', '-e', '-F', '-I', '-i', '-J', '-L', '-l',
  '-m', '-O', '-o', '-p', '-Q', '-R', '-S', '-W', '-w'
])

/** Extracts the destination host from an `ssh …` command (null if none). */
function sshHost(command: string): string | null {
  const tokens = command.trim().split(/\s+/).slice(1) // drop "ssh"
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.startsWith('-')) {
      if (SSH_VALUE_FLAGS.has(t)) i++ // skip this flag's value token
      continue
    }
    // First bare token is the destination, possibly user@host.
    return t.includes('@') ? (t.split('@').pop() as string) : t
  }
  return null
}

export default function App(): JSX.Element {
  const [tabs, setTabs] = useState<Tab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  /** When true, the strip collapses to icons only (titles hidden). */
  const [compact, setCompact] = useState(false)
  /** Working directory -> last icon used there. Persisted and reapplied. */
  const [iconsByPath, setIconsByPath] = useState<Record<string, IconRef>>({})
  /** Gate persistence until the initial load finishes (avoids clobbering). */
  const [loaded, setLoaded] = useState(false)
  /** Per-tab activity status, shown as a dot on each tab. */
  const [statuses, setStatuses] = useState<Record<string, TerminalStatus>>({})
  /** Shown when the window close button is clicked. */
  const [closing, setClosing] = useState(false)
  /** Most-recently-used working dirs (newest first) for the File menu. */
  const [recentDirs, setRecentDirs] = useState<string[]>([])

  // Latest values for use inside stable callbacks without re-creating them.
  const tabsRef = useRef(tabs)
  const iconsRef = useRef(iconsByPath)
  const activeIdRef = useRef(activeId)
  const recentDirsRef = useRef(recentDirs)
  tabsRef.current = tabs
  iconsRef.current = iconsByPath
  activeIdRef.current = activeId
  recentDirsRef.current = recentDirs

  /** Flush the latest state to disk immediately (bypasses the save debounce). */
  const persistNow = useCallback(async () => {
    await window.glyph.flushState({
      tabs: tabsRef.current.map((t) => ({
        glyph: t.glyph,
        image: t.image,
        title: t.title,
        cwd: t.cwd,
        reconnect: t.reconnect
      })),
      iconsByPath: iconsRef.current,
      recentDirs: recentDirsRef.current
    })
  }, [])

  /** Save everything, then quit. Used by every quit path. */
  const flushAndQuit = useCallback(async () => {
    await persistNow()
    window.glyph.quit()
  }, [persistNow])

  const addTab = useCallback((cwd: string = window.glyph.homeDir, title?: string) => {
    const remembered = iconsRef.current[cwd]
    const id = crypto.randomUUID()
    setTabs((prev) => {
      const tab: Tab = {
        id,
        cwd,
        glyph: remembered?.glyph ?? GLYPHS[prev.length % GLYPHS.length],
        image: remembered?.image,
        title: title ?? `Terminal ${prev.length + 1}`
      }
      return [...prev, tab]
    })
    setActiveId(id)
    // Track as a recent directory (newest first, deduped, capped).
    setRecentDirs((prev) => [cwd, ...prev.filter((d) => d !== cwd)].slice(0, 10))
  }, [])

  const setStatus = useCallback((id: string, status: TerminalStatus) => {
    setStatuses((prev) =>
      prev[id] === status ? prev : { ...prev, [id]: status }
    )
  }, [])

  /**
   * Remember an `ssh …` command typed in a tab (for reconnect on restore) and
   * label the tab with the host (title + 🌐 glyph). Doesn't touch a custom
   * image or the icon-by-path memory.
   */
  const rememberReconnect = useCallback((id: string, command: string) => {
    const host = sshHost(command)
    setTabs((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              reconnect: command,
              title: host ?? t.title,
              glyph: host ? '🌐' : t.glyph
            }
          : t
      )
    )
  }, [])

  /** Run the remembered reconnect command and hide the suggestion. */
  const reconnect = useCallback((id: string) => {
    const tab = tabsRef.current.find((t) => t.id === id)
    if (tab?.reconnect) window.glyph.write(id, tab.reconnect + '\r')
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, suggestReconnect: false } : t))
    )
  }, [])

  const dismissReconnect = useCallback((id: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, suggestReconnect: false } : t))
    )
  }, [])

  const renameTab = useCallback((id: string, title: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)))
  }, [])

  /** Records an icon against a tab's working directory for future reuse. */
  const remember = (id: string, ref: IconRef) => {
    const tab = tabsRef.current.find((t) => t.id === id)
    if (tab) setIconsByPath((m) => ({ ...m, [tab.cwd]: ref }))
  }

  const setGlyph = useCallback((id: string, glyph: string) => {
    // Choosing an emoji/label clears any custom image.
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, glyph, image: undefined } : t))
    )
    remember(id, { glyph })
  }, [])

  const setImage = useCallback((id: string, image: string) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, image } : t)))
    remember(id, { image })
  }, [])

  const closeTab = useCallback((id: string) => {
    window.glyph.kill(id)
    setStatuses((prev) => {
      const { [id]: _removed, ...rest } = prev
      return rest
    })
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id)
      const next = prev.filter((t) => t.id !== id)
      setActiveId((current) => {
        if (current !== id) return current
        if (next.length === 0) return null
        // Activate the neighbour that took this tab's place.
        return next[Math.min(idx, next.length - 1)].id
      })
      return next
    })
  }, [])

  // Load persisted state once, then restore tabs or bootstrap a default one.
  useEffect(() => {
    let cancelled = false
    window.glyph.loadState().then((state) => {
      if (cancelled) return
      setIconsByPath(state.iconsByPath ?? {})
      setRecentDirs(state.recentDirs ?? [])
      if (state.tabs.length > 0) {
        const restored: Tab[] = state.tabs.map((pt) => ({
          id: crypto.randomUUID(),
          glyph: pt.glyph,
          image: pt.image,
          title: pt.title,
          cwd: pt.cwd,
          reconnect: pt.reconnect,
          // Offer to reconnect a remembered ssh session on restore.
          suggestReconnect: !!pt.reconnect
        }))
        setTabs(restored)
        setActiveId(restored[0].id)
      } else {
        addTab()
      }
      setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [addTab])

  // Wire main-process events: close button, Explorer open, menu commands.
  useEffect(() => {
    const offClose = window.glyph.onCloseRequest(() => setClosing(true))
    const offOpen = window.glyph.onOpenPath((dir) => addTab(dir, basename(dir)))
    const offMenu = window.glyph.onMenuCommand((cmd) => {
      switch (cmd) {
        case 'new-tab':
          addTab()
          break
        case 'close-tab':
          if (activeIdRef.current) closeTab(activeIdRef.current)
          break
        case 'close-all':
          void flushAndQuit()
          break
        case 'toggle-compact':
          setCompact((c) => !c)
          break
        case 'clear-recent':
          setRecentDirs([])
          break
      }
    })
    return () => {
      offClose()
      offOpen()
      offMenu()
    }
  }, [addTab, closeTab, flushAndQuit])

  // Push recent dirs to the main process so the File menu stays in sync.
  useEffect(() => {
    window.glyph.updateRecentDirs(recentDirs)
  }, [recentDirs])

  // Debounced persistence of tabs + icon memory + recent dirs.
  useEffect(() => {
    if (!loaded) return
    const handle = setTimeout(() => {
      window.glyph.saveState({
        tabs: tabs.map((t) => ({
          glyph: t.glyph,
          image: t.image,
          title: t.title,
          cwd: t.cwd,
          reconnect: t.reconnect
        })),
        iconsByPath,
        recentDirs
      })
    }, 400)
    return () => clearTimeout(handle)
  }, [tabs, iconsByPath, recentDirs, loaded])

  return (
    <div className="app">
      <TabStrip
        tabs={tabs}
        activeId={activeId}
        compact={compact}
        statuses={statuses}
        onSelect={setActiveId}
        onClose={closeTab}
        onAdd={() => addTab()}
        onRename={renameTab}
        onSetGlyph={setGlyph}
        onSetImage={setImage}
        onToggleCompact={() => setCompact((c) => !c)}
      />
      <div className="terminal-area">
        {tabs.map((tab) => (
          <TerminalView
            key={tab.id}
            id={tab.id}
            cwd={tab.cwd}
            active={tab.id === activeId}
            onStatus={setStatus}
            onDetectReconnect={rememberReconnect}
            suggestReconnect={tab.suggestReconnect ? tab.reconnect ?? null : null}
            onReconnect={() => reconnect(tab.id)}
            onDismissReconnect={() => dismissReconnect(tab.id)}
          />
        ))}
        {tabs.length === 0 && (
          <div className="empty-state">No terminals. Click + to open one.</div>
        )}
      </div>

      {closing && (
        <CloseDialog
          activeTitle={tabs.find((t) => t.id === activeId)?.title ?? null}
          onCloseTab={() => {
            if (activeId) closeTab(activeId)
            setClosing(false)
          }}
          onQuit={() => void flushAndQuit()}
          onCancel={() => setClosing(false)}
        />
      )}
    </div>
  )
}
