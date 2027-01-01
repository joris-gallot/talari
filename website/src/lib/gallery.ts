// The skins people share (skins/gallery in the app's repository), read at build time: each .talari-skin file offered
// on /skins with its window under it (website/src/assets/gallery, captured by scripts/hero.sh gallery).
import type { ImageMetadata } from 'astro'
import type { Scheme } from './themes'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { gunzipSync } from 'node:zlib'
import { getImage } from 'astro:assets'

export interface Preview {
  src: string
  srcset: string
}

export interface GallerySkin {
  id: string
  name: string
  author: string | null
  description: string | null
  /** Its background, ink and accent in each appearance it gives, for a swatch. */
  colors: Partial<Record<Scheme, { background: string, foreground: string, primary: string }>>
  bytes: Uint8Array<ArrayBuffer>
  size: number
}

// The build runs in website/, beside the app's skins/ (in Docker too: /app/website and /app/skins).
const folder = join(process.cwd(), '..', 'skins', 'gallery')

function read(file: string): GallerySkin {
  const bytes = new Uint8Array(readFileSync(join(folder, file)))
  const skin = JSON.parse(gunzipSync(bytes).toString('utf8')) as Record<string, any>
  const id = file.replace(/\.talari-skin$/, '')
  // What the app checks in full on adding it: here only what the page shows, so a broken file fails the build.
  if (skin.format !== 'talari-skin/1' || skin.id !== id || typeof skin.name !== 'string')
    throw new Error(`skins/gallery/${file}: not a talari-skin/1 named after its id`)
  const colors: GallerySkin['colors'] = {}
  for (const scheme of ['light', 'dark'] as const) {
    const palette = skin.palette?.[scheme]
    if (palette?.background)
      colors[scheme] = { background: palette.background, foreground: palette.foreground ?? 'currentColor', primary: palette.primary ?? palette.foreground ?? 'currentColor' }
  }
  return { id, name: skin.name, author: skin.author ?? null, description: skin.description ?? null, colors, bytes, size: bytes.length }
}

export const gallerySkins: readonly GallerySkin[] = readdirSync(folder)
  .filter(file => file.endsWith('.talari-skin'))
  .sort()
  .map(read)

const files = import.meta.glob<ImageMetadata>('../assets/gallery/*.webp', { eager: true, import: 'default' })

/** The captures as files, by `<id>-<scheme>`. */
export const previewFiles: Record<string, ImageMetadata> = Object.fromEntries(Object.entries(files).map(([path, file]) => [path.replace(/^.*\/|\.webp$/g, ''), file]))

// A card spans a third of the page's column on a computer, the column on a phone.
export const previewSizes = '(min-width: 72rem) 22rem, (min-width: 48rem) calc((100vw - 5rem) / 2), calc(100vw - 3rem)'

/** The captures of the gallery's skins, by `<id>-<scheme>`; a skin without one shows its colors instead. */
export async function loadPreviews(): Promise<Record<string, Preview>> {
  const entries = await Promise.all(Object.entries(previewFiles).map(async ([key, file]) => {
    const image = await getImage({ src: file, format: 'webp', widths: [480, 720, 960] })
    return [key, { src: image.src, srcset: image.srcSet.attribute }] as const
  }))
  return Object.fromEntries(entries)
}
