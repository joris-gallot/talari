// The look the page wears: the skin picked (kept between visits) and the visitor's appearance, applied to the
// page's colors and to the hero's ground. Base.astro's head applies the colors before the first paint the same way.
import type { Look, Scheme, SiteTheme } from './themes'
import { drawGround } from './ground'
import { posterPhase } from './themes'

const key = 'talari.site.skin'

export function lookOf(themes: SiteTheme[], id: string, scheme: Scheme): { theme: SiteTheme, look: Look } {
  const theme = themes.find(t => t.id === id) ?? themes[0]!
  return { theme, look: theme.looks[scheme][posterPhase[scheme]] }
}

export function applyColors(look: Look) {
  const style = document.documentElement.style
  style.setProperty('--bg', look.background)
  style.setProperty('--fg', look.foreground)
  style.setProperty('--primary', look.primary)
  style.setProperty('--on-primary', look.onPrimary)
  style.setProperty('--muted', look.muted)
}

export function startTheming(themes: SiteTheme[], fallback: string) {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const canvas = document.querySelector<HTMLCanvasElement>('[data-ground]')
  const copy = document.querySelector('[data-ground-copy]')
  const stage = document.querySelector('[data-ground-stage]')
  const ground = canvas && copy && stage ? drawGround(canvas, copy, stage) : null
  // A link can name a skin (`?skin=rivage`): shown, not kept.
  let picked = new URLSearchParams(location.search).get('skin') ?? localStorage.getItem(key) ?? fallback

  function show() {
    const scheme: Scheme = dark.matches ? 'dark' : 'light'
    const { theme, look } = lookOf(themes, picked, scheme)
    applyColors(look)
    document.documentElement.dataset.skin = theme.id
    document.documentElement.style.colorScheme = scheme
    for (const option of document.querySelectorAll<HTMLButtonElement>('[data-skin-option]'))
      option.setAttribute('aria-pressed', String(option.dataset.skinOption === theme.id))
    // Stands in for the app until the live demo runs there: the window under this look.
    const poster = document.querySelector<HTMLImageElement>('[data-poster]')
    if (poster)
      poster.src = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/posters/${theme.id}-${scheme}.webp`
    const name = document.querySelector('[data-skin-name]')
    if (name)
      name.textContent = theme.description
    // Atlas' color, the first agent's in the app (theme.json `profile-1`), for Plume's glow.
    void ground?.show({ ground: look.ground, paper: look.background, ink: look.foreground, accent: 'oklch(0.6 0.1 255)', dark: scheme === 'dark' })
  }

  for (const option of document.querySelectorAll<HTMLButtonElement>('[data-skin-option]')) {
    option.addEventListener('click', () => {
      picked = option.dataset.skinOption!
      localStorage.setItem(key, picked)
      show()
    })
  }
  dark.addEventListener('change', show)
  show()
}
