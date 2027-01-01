import type { APIRoute } from 'astro'
import { getImage } from 'astro:assets'
import { gallerySkins, previewFiles } from '../../lib/gallery'

// What the app's More Skins lists (store/gallery.ts): each gallery skin, its file's link and a small window under it.
export const GET: APIRoute = async ({ site }) => {
  const origin = site ?? new URL('https://talari.dev')
  const preview = async (key: string) => {
    const file = previewFiles[key]
    return file ? new URL((await getImage({ src: file, format: 'webp', width: 720 })).src, origin).href : null
  }
  const skins = await Promise.all(gallerySkins.map(async (skin) => {
    const light = await preview(`${skin.id}-light`)
    const dark = await preview(`${skin.id}-dark`)
    return {
      id: skin.id,
      name: skin.name,
      author: skin.author,
      description: skin.description,
      link: new URL(`/skins/${skin.id}.talari-skin`, origin).href,
      size: skin.size,
      preview: light || dark ? { light: light ?? dark, dark: dark ?? light } : null,
    }
  }))
  const body = { format: 'talari-gallery/1', page: new URL('/skins', origin).href, skins }
  return new Response(JSON.stringify(body, null, 2), { headers: { 'Content-Type': 'application/json' } })
}
