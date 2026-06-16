import { useState } from 'react'
import { TerminalStatus } from '@shared/ipc'
import { Tab } from '../types'
import TabContextMenu from './TabContextMenu'
import EmojiPicker from './EmojiPicker'
import TabIcon from './TabIcon'

interface Props {
  tabs: Tab[]
  activeId: string | null
  compact: boolean
  statuses: Record<string, TerminalStatus>
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onAdd: () => void
  onRename: (id: string, title: string) => void
  onSetGlyph: (id: string, glyph: string) => void
  onSetImage: (id: string, src: string) => void
  onToggleCompact: () => void
}

const STATUS_LABEL: Record<TerminalStatus, string> = {
  running: 'Running',
  idle: 'Done',
  waiting: 'Waiting for input',
  plain: ''
}

interface Anchor {
  tabId: string
  x: number
  y: number
}

export default function TabStrip({
  tabs,
  activeId,
  compact,
  statuses,
  onSelect,
  onClose,
  onAdd,
  onRename,
  onSetGlyph,
  onSetImage,
  onToggleCompact
}: Props): JSX.Element {
  const [menu, setMenu] = useState<Anchor | null>(null)
  const [picker, setPicker] = useState<Anchor | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  /** Tab pending a middle-click close confirmation. */
  const [confirmClose, setConfirmClose] = useState<Tab | null>(null)

  const startRename = (tab: Tab) => {
    setEditingId(tab.id)
    setDraft(tab.title)
  }

  const commitRename = () => {
    if (editingId) {
      const title = draft.trim()
      if (title) onRename(editingId, title)
    }
    setEditingId(null)
  }

  const pickerTab = picker && tabs.find((t) => t.id === picker.tabId)

  return (
    <nav className={`tab-strip ${compact ? 'tab-strip--compact' : ''}`}>
      <div className="tab-list">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`tab ${tab.id === activeId ? 'tab--active' : ''}`}
            title={compact ? tab.title : undefined}
            onClick={() => onSelect(tab.id)}
            onDoubleClick={() => startRename(tab)}
            onMouseDown={(e) => {
              // Suppress the middle-click autoscroll cursor.
              if (e.button === 1) e.preventDefault()
            }}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault()
                setConfirmClose(tab)
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenu({ tabId: tab.id, x: e.clientX, y: e.clientY })
            }}
          >
            <span className="tab__glyph">
              <TabIcon glyph={tab.glyph} image={tab.image} />
              {(() => {
                const status = statuses[tab.id]
                // No badge for plain shells (no TUI running).
                if (!status || status === 'plain') return null
                return (
                  <span
                    className={`tab__badge tab__badge--${status}`}
                    title={STATUS_LABEL[status]}
                  >
                    {status === 'waiting' ? '!' : status === 'idle' ? '✓' : ''}
                  </span>
                )
              })()}
            </span>
            {editingId === tab.id ? (
              <input
                className="tab__rename"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename()
                  if (e.key === 'Escape') setEditingId(null)
                }}
              />
            ) : (
              !compact && <span className="tab__title">{tab.title}</span>
            )}
            {!compact && (
              <span
                className="tab__close"
                role="button"
                aria-label="Close tab"
                onClick={(e) => {
                  e.stopPropagation()
                  onClose(tab.id)
                }}
              >
                ×
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="tab-strip__footer">
        <button className="strip-btn" onClick={onAdd} title="New terminal">
          +
        </button>
        <button
          className="strip-btn"
          onClick={onToggleCompact}
          title={compact ? 'Show tab names' : 'Hide tab names'}
        >
          {compact ? '↔' : '↤'}
        </button>
      </div>

      {menu && (
        <TabContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              label: 'Rename',
              onClick: () => {
                const tab = tabs.find((t) => t.id === menu.tabId)
                if (tab) startRename(tab)
              }
            },
            {
              label: 'Set icon / emoji…',
              onClick: () => setPicker({ tabId: menu.tabId, x: menu.x, y: menu.y })
            },
            {
              label: 'Close tab',
              danger: true,
              onClick: () => onClose(menu.tabId)
            }
          ]}
        />
      )}

      {picker && pickerTab && (
        <EmojiPicker
          x={picker.x}
          y={picker.y}
          current={pickerTab.glyph}
          onPick={(glyph) => {
            onSetGlyph(picker.tabId, glyph)
            setPicker(null)
          }}
          onPickImage={(src) => {
            onSetImage(picker.tabId, src)
            setPicker(null)
          }}
          onClose={() => setPicker(null)}
        />
      )}

      {confirmClose && (
        <div className="modal-backdrop" onClick={() => setConfirmClose(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal__title">Close tab?</h2>
            <p className="modal__body">
              Close “{confirmClose.title}”? This ends its terminal session.
            </p>
            <div className="modal__actions">
              <button
                className="modal__btn modal__btn--danger"
                onClick={() => {
                  onClose(confirmClose.id)
                  setConfirmClose(null)
                }}
              >
                Close tab
              </button>
              <button
                className="modal__btn modal__btn--ghost"
                onClick={() => setConfirmClose(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </nav>
  )
}
