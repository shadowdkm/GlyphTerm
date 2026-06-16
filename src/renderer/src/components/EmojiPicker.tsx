import { useEffect, useRef, useState } from 'react'

interface Props {
  /** Screen position to anchor the popover near (the clicked tab). */
  x: number
  y: number
  current: string
  onPick: (glyph: string) => void
  onPickImage: (src: string) => void
  onClose: () => void
}

/** Curated palette spanning faces, animals, food, nature, objects, tech and symbols. */
const PALETTE = [
  '😀', '😎', '🤖', '👾', '👻', '🤡', '😺', '🙈',
  '🦊', '🐙', '🦉', '🐢', '🦋', '🐝', '🐞', '🦀',
  '🐳', '🐬', '🦄', '🐉', '🦖', '🐺', '🦅', '🐧',
  '🌵', '🌲', '🍀', '🌸', '🌻', '🍁', '🌊', '🔥',
  '⚡', '❄️', '🌈', '⭐', '🌙', '☀️', '💧', '🪐',
  '🍎', '🍊', '🍋', '🍓', '🍇', '🍉', '🍔', '🍕',
  '☕', '🍺', '🍰', '🍫', '🌶️', '🥑', '🍣', '🍪',
  '🚀', '✈️', '🚗', '🛸', '⚓', '🧭', '🗺️', '🏝️',
  '💻', '🖥️', '⌨️', '🖱️', '📱', '🕹️', '💾', '📦',
  '⚙️', '🔧', '🛠️', '🔌', '🔋', '🧰', '🪛', '🧲',
  '🧠', '🧪', '🔬', '🔭', '🧬', '📡', '🛰️', '🤯',
  '🔑', '🔒', '🛡️', '🎯', '🚩', '📌', '🏷️', '🔖',
  '🟢', '🔵', '🟡', '🔴', '🟣', '🟠', '⚫', '⚪',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🤍', '🖤',
  '✅', '⚠️', '⛔', '💡', '🎨', '🎵', '📈', '🏆'
]

export default function EmojiPicker({
  x,
  y,
  current,
  onPick,
  onPickImage,
  onClose
}: Props): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [hint, setHint] = useState('')

  // Dismiss on outside click or Escape.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const commitText = () => {
    const v = text.trim()
    if (v) onPick(v)
  }

  const commitUrl = () => {
    const v = url.trim()
    if (/^(https?:|data:image\/)/i.test(v)) onPickImage(v)
    else setHint('Enter an http(s) or data:image URL')
  }

  const fileToDataUrl = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => onPickImage(reader.result as string)
    reader.readAsDataURL(file)
  }

  // Ctrl+V of an image copied from a website, or a pasted image URL.
  const onPaste = (e: React.ClipboardEvent) => {
    const file = Array.from(e.clipboardData.items)
      .find((i) => i.type.startsWith('image/'))
      ?.getAsFile()
    if (file) {
      e.preventDefault()
      fileToDataUrl(file)
    }
  }

  // Native clipboard read — works after copying an image from a browser.
  const pasteFromClipboard = async () => {
    const src = await window.glyph.readClipboardImage()
    if (src) onPickImage(src)
    else setHint('No image found on the clipboard')
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const file = Array.from(e.dataTransfer.files).find((f) =>
      f.type.startsWith('image/')
    )
    if (file) fileToDataUrl(file)
  }

  return (
    <div
      ref={ref}
      className="emoji-picker"
      style={{ left: x, top: y }}
      role="dialog"
      onPaste={onPaste}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <div className="emoji-grid">
        {PALETTE.map((g, i) => (
          <button
            key={`${g}-${i}`}
            className={`emoji-cell ${g === current ? 'emoji-cell--active' : ''}`}
            onClick={() => onPick(g)}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="emoji-custom">
        <input
          placeholder="Type emoji or label…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitText()
          }}
        />
        <button onClick={commitText} disabled={!text.trim()}>
          Set
        </button>
      </div>

      <div className="emoji-divider">— or use an image —</div>

      <div className="emoji-custom">
        <input
          placeholder="Paste image URL (png / data:)…"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value)
            setHint('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitUrl()
          }}
        />
        <button onClick={commitUrl} disabled={!url.trim()}>
          Set
        </button>
      </div>

      <button className="emoji-paste-btn" onClick={pasteFromClipboard}>
        📋 Paste image from clipboard
      </button>
      <div className="emoji-paste-note">
        …or press Ctrl+V / drop an image file here
      </div>
      {hint && <div className="emoji-hint">{hint}</div>}
    </div>
  )
}
