// The looks the page wears, read at build time from the app beside it: Talari's own colors from theme.json, and the
// skins it ships (skins/), each by time of day and appearance.
import type { ImageMetadata } from 'astro'
import { shippedSkins } from '../../../skins'
import theme from '../../../theme.json'

export type Phase = 'morning' | 'day' | 'evening' | 'night'
export type Scheme = 'light' | 'dark'

export const phases: readonly Phase[] = ['morning', 'day', 'evening', 'night']

// The hour the posters were captured at (scripts/hero.sh): the page wears it too, so the ground matches the window.
// The live app will bring back the visitor's own hour.
export const posterPhase: Record<Scheme, Phase> = { light: 'day', dark: 'evening' }

/** A poster's name: its capture's file, `<theme>-<scheme>.webp`. */
export const posterKey = (theme: string, scheme: Scheme) => `${theme}-${scheme}`

/** What the page's ground draws: a picture through Talari's dots, Plume's glow, or Talari's own quiet corners. */
export type Ground = { kind: 'picture', src: string, width: number, height: number } | { kind: 'glow' } | { kind: 'corners' }

export interface Look {
  background: string
  foreground: string
  primary: string
  onPrimary: string
  muted: string
  ground: Ground
}

export interface SiteTheme {
  id: string
  name: string
  description: string
  looks: Record<Scheme, Record<Phase, Look>>
}

type Palette = Partial<Record<'background' | 'foreground' | 'primary' | 'muted-foreground', string>>
interface SkinVariant { when?: { day?: Phase }, palette?: Partial<Record<Scheme, Palette>>, background?: { src?: string, kind?: string } }
interface SkinData extends SkinVariant { id: string, name: string, description: string, variants?: SkinVariant[] }

const pictures = import.meta.glob<ImageMetadata>('../../../skins/*/*.webp', { eager: true, import: 'default' })

function picture(skin: string, src: string): Ground {
  const name = src.replace(/^assets\//, '')
  const found = Object.entries(pictures).find(([path]) => path.endsWith(`/skins/${skin}/${name}`))?.[1]
  if (!found)
    throw new Error(`${skin}: no picture ${name}`)
  return { kind: 'picture', src: found.src, width: found.width, height: found.height }
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

/** The color text takes on a `primary` button: whichever of the palette's ground and ink reads better on it. */
function onPrimary(primary: string, background: string, foreground: string) {
  return contrast(primary, background) >= contrast(primary, foreground) ? background : foreground
}

function skinTheme(skin: SkinData): SiteTheme {
  const looks = { light: {}, dark: {} } as Record<Scheme, Record<Phase, Look>>
  for (const scheme of ['light', 'dark'] as const) {
    for (const phase of phases) {
      const variant = skin.variants?.find(v => v.when?.day === phase)
      const palette = { ...skin.palette?.[scheme], ...variant?.palette?.[scheme] }
      const background = { ...skin.background, ...variant?.background }
      const { background: bg, foreground: fg, primary } = palette as Required<Palette>
      looks[scheme][phase] = {
        background: bg,
        foreground: fg,
        primary,
        onPrimary: onPrimary(primary, bg, fg),
        muted: palette['muted-foreground']!,
        ground: background.kind === 'image' ? picture(skin.id, background.src!) : { kind: 'glow' },
      }
    }
  }
  return { id: skin.id, name: skin.name, description: skin.description, looks }
}

function talariTheme(): SiteTheme {
  const vars = theme.cssVars
  const look = (scheme: Scheme): Look => ({
    background: vars[scheme].background,
    foreground: vars[scheme].foreground,
    primary: vars[scheme].primary,
    onPrimary: vars[scheme]['primary-foreground'],
    muted: vars[scheme]['muted-foreground'],
    ground: { kind: 'corners' },
  })
  const all = (scheme: Scheme) => Object.fromEntries(phases.map(phase => [phase, look(scheme)])) as Record<Phase, Look>
  return { id: 'talari', name: 'Talari', description: 'Talari\'s own colors', looks: { light: all('light'), dark: all('dark') } }
}

export const siteThemes: SiteTheme[] = [
  talariTheme(),
  ...shippedSkins.map(shipped => skinTheme((shipped as { skin: SkinData }).skin)),
]

/** The look a first visit shows: Ciel, following the visitor's hour. */
export const defaultTheme = 'ciel'
