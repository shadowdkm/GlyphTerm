import type { GlyphApi } from './index'

declare global {
  interface Window {
    glyph: GlyphApi
  }
}

export {}
