import type { APIRoute } from 'astro'
import { llmsText } from '../lib/content'

// https://llmstxt.org: the page in Markdown, for the assistants that read sites on someone's behalf.
export const GET: APIRoute = ({ site }) => {
  const origin = (site ?? new URL('https://talari.dev')).origin
  return new Response(llmsText(origin), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
