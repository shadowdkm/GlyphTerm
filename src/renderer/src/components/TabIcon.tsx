import { useEffect, useState } from 'react'

interface Props {
  glyph: string
  image?: string
  /** Pixel size of the rendered icon. */
  size?: number
}

/** Renders a tab's custom image if present and loadable, otherwise the glyph. */
export default function TabIcon({ glyph, image, size = 18 }: Props): JSX.Element {
  const [broken, setBroken] = useState(false)

  // Reset the broken flag whenever the source changes.
  useEffect(() => setBroken(false), [image])

  if (image && !broken) {
    return (
      <img
        className="tab-icon-img"
        style={{ width: size, height: size }}
        src={image}
        alt=""
        onError={() => setBroken(true)}
      />
    )
  }
  return (
    <span className="tab-icon-glyph" style={{ fontSize: size }}>
      {glyph}
    </span>
  )
}
