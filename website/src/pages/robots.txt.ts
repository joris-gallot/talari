import type { APIRoute } from 'astro'

export const GET: APIRoute = ({ site }) => {
  const origin = (site ?? new URL('https://talari.dev')).origin
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap-index.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
