import type { APIRoute } from 'astro'

export const GET: APIRoute = ({ site }) => {
  const origin = (site ?? new URL('https://talari.dev')).origin
  // The demo is the hero's frame, not a page of its own.
  return new Response(`User-agent: *\nAllow: /\nDisallow: /demo/\n\nSitemap: ${origin}/sitemap-index.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
