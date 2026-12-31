// The hero's captures of the window (scripts/hero.sh), one per theme and appearance, each resized for the screens
// that show it and hashed into /_astro/ at build time. Read by index.astro only: getImage runs at build.
import type { ImageMetadata } from 'astro'
import { getImage } from 'astro:assets'

export interface Poster {
  src: string
  srcset: string
}

/** Keyed by `posterKey`, as the files are named. */
export type Posters = Record<string, Poster>

// The poster spans the page's max-w-6xl column, less its px-6 padding.
export const posterSizes = '(min-width: 72rem) 69rem, calc(100vw - 3rem)'

const files = import.meta.glob<ImageMetadata>('../assets/posters/*.webp', { eager: true, import: 'default' })

export async function loadPosters(): Promise<Posters> {
  const entries = await Promise.all(Object.entries(files).map(async ([path, file]) => {
    const image = await getImage({ src: file, format: 'webp', widths: [640, 960, 1280, file.width] })
    return [path.replace(/^.*\/|\.webp$/g, ''), { src: image.src, srcset: image.srcSet.attribute }] as const
  }))
  return Object.fromEntries(entries)
}
