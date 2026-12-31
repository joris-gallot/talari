// The look the page wears: the skin picked (kept between visits) and the visitor's appearance, applied to the
// page's colors and to its grounds (the hero's, and the band before the footer). Base.astro's head applies the colors
// before the first paint the same way.
// Once the live app runs in the hero it leads: the page wears the theme it shows, at the visitor's hour as the app does,
// and the picker asks the app for a skin.
import type { PostedTheme } from './demo'
import type { Posters } from './posters'
import type { Ground, Look, Phase, Scheme, SiteTheme } from './themes'
import { startDemo, tokenOf } from './demo'
import { drawGround } from './ground'
import { posterKey, posterPhase } from './themes'

const key = 'talari.site.skin'

type Colors = Pick<Look, 'background' | 'foreground' | 'primary' | 'onPrimary' | 'muted'>

/** Where the day is, as the app's skins read it (gateway/skin-format.ts `dayPhase`). */
function dayPhase(hour: number): Phase {
  return hour < 6 || hour >= 21 ? 'night' : hour < 10 ? 'morning' : hour < 18 ? 'day' : 'evening'
}

export function lookOf(themes: SiteTheme[], id: string, scheme: Scheme, phase: Phase): { theme: SiteTheme, look: Look } {
  const theme = themes.find(t => t.id === id) ?? themes[0]!
  return { theme, look: theme.looks[scheme][phase] }
}

export function applyColors(look: Colors) {
  const style = document.documentElement.style
  style.setProperty('--bg', look.background)
  style.setProperty('--fg', look.foreground)
  style.setProperty('--primary', look.primary)
  style.setProperty('--on-primary', look.onPrimary)
  style.setProperty('--muted', look.muted)
}

export function startTheming(themes: SiteTheme[], posters: Posters, fallback: string) {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  // Each ground with the copy and the stage of its own section.
  const grounds = [...document.querySelectorAll<HTMLCanvasElement>('[data-ground]')].flatMap((canvas) => {
    const copy = canvas.parentElement?.querySelector('[data-ground-copy]')
    const stage = canvas.parentElement?.querySelector('[data-ground-stage]')
    const ground = copy && stage ? drawGround(canvas, copy, stage) : null
    return ground ? [ground] : []
  })
  // The hero's window: its capture, then the live app.
  const stage = document.querySelector<HTMLElement>('[data-poster]')
  // A link can name a skin (`?skin=rivage`): shown, not kept.
  let picked = new URLSearchParams(location.search).get('skin') ?? localStorage.getItem(key) ?? fallback
  // The app's theme, once it runs.
  let posted: PostedTheme | null = null

  function wear(id: string | null, colors: Colors, scheme: Scheme, kind: Ground, description: string) {
    applyColors(colors)
    document.documentElement.dataset.skin = id ?? ''
    document.documentElement.style.colorScheme = scheme
    for (const option of document.querySelectorAll<HTMLButtonElement>('[data-skin-option]'))
      option.setAttribute('aria-pressed', String(option.dataset.skinOption === id))
    const name = document.querySelector('[data-skin-name]')
    if (name)
      name.textContent = description
    // Atlas' color, the first agent's in the app (theme.json `profile-1`), for Plume's glow.
    for (const ground of grounds)
      void ground.show({ ground: kind, paper: colors.background, ink: colors.foreground, accent: 'oklch(0.6 0.1 255)', dark: scheme === 'dark' })
  }

  function show() {
    if (posted && !themes.some(t => t.id === posted!.theme)) {
      // A theme the page does not know (an agent's Hermes skin, one Hermes made in the demo): its colors only.
      const token = (name: string, otherwise: string) => tokenOf(posted!, name) ?? otherwise
      const colors = {
        background: token('background', '#fff'),
        foreground: token('foreground', '#000'),
        primary: token('primary', '#000'),
        onPrimary: token('primary-foreground', '#fff'),
        muted: token('muted-foreground', '#666'),
      }
      wear(null, colors, posted.appearance, { kind: 'corners' }, posted.name)
      return
    }
    const scheme: Scheme = posted?.appearance ?? (dark.matches ? 'dark' : 'light')
    // The capture is of one hour; the app follows the visitor's.
    const phase = posted ? dayPhase(new Date().getHours()) : posterPhase[scheme]
    const { theme, look } = lookOf(themes, posted?.theme ?? picked, scheme, phase)
    wear(theme.id, look, scheme, look.ground, theme.description)
    const poster = posters[posterKey(theme.id, scheme)]
    if (stage instanceof HTMLImageElement && !posted && poster && stage.getAttribute('src') !== poster.src) {
      stage.srcset = poster.srcset
      stage.src = poster.src
    }
  }

  const demo = stage?.parentElement
    ? startDemo(stage.parentElement, () => picked, (theme) => {
        // Running: what only the app can do shows.
        if (!posted) {
          for (const element of document.querySelectorAll<HTMLElement>('[data-demo-only]'))
            element.hidden = false
        }
        if (themes.some(t => t.id === theme.theme)) {
          picked = theme.theme
        }
        posted = theme
        show()
      })
    : null

  for (const option of document.querySelectorAll<HTMLButtonElement>('[data-skin-option]')) {
    option.addEventListener('click', () => {
      picked = option.dataset.skinOption!
      localStorage.setItem(key, picked)
      // The app answers with the theme it then shows.
      if (posted)
        demo?.showTheme(picked)
      else
        show()
    })
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-demo-message]')) {
    button.addEventListener('click', () => {
      demo?.sendMessage(button.dataset.demoMessage!)
      stage?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
    })
  }
  dark.addEventListener('change', show)
  show()
}
