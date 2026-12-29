// The live app in the hero, on a computer: the web demo (`/demo/`, drawn by scripts/demo.sh) framed over the window's
// capture, which stays on phones, while the demo loads, and when it is not there. The app and the page talk through
// its host module (demo/host.js in the app): AGENTS.md, The web demo, lists the messages.

/** What `talari.theme` carries: the theme the app shows, its name, its appearance, and its tokens in each. */
export interface PostedTheme {
  theme: string
  name: string
  appearance: 'light' | 'dark'
  light: Record<string, string>
  dark: Record<string, string>
}

export interface Demo {
  showTheme: (theme: string) => void
  sendMessage: (text: string) => void
}

function wanted() {
  return matchMedia('(min-width: 1024px) and (pointer: fine)').matches
    && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
}

/**
 * Frames the demo once the page has loaded, launched on `theme()` (read then, as the visitor may have picked another
 * meanwhile), and calls `onTheme` with each theme it shows, the first once it runs.
 */
export function startDemo(stage: HTMLElement, theme: () => string, onTheme: (theme: PostedTheme) => void): Demo | null {
  if (!wanted())
    return null
  const frame = document.createElement('iframe')
  frame.title = 'Talari, running in this page'
  frame.className = 'absolute inset-0 size-full rounded-[calc(32/1920*100cqw)] bg-transparent opacity-0 transition-opacity duration-500'
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  let running = false
  const queued: { name: string, data: unknown }[] = []
  const send = (name: string, data: unknown) => {
    if (running)
      frame.contentWindow?.postMessage({ name, data }, location.origin)
    else
      queued.push({ name, data })
  }

  addEventListener('message', (event) => {
    if (event.source !== frame.contentWindow || event.origin !== location.origin)
      return
    const { name, data } = (event.data ?? {}) as { name?: unknown, data?: PostedTheme }
    if (name !== 'talari.theme' || !data)
      return
    if (!running) {
      running = true
      frame.classList.replace('opacity-0', 'opacity-100')
      frame.removeAttribute('aria-hidden')
      frame.tabIndex = 0
      for (const { name, data } of queued.splice(0))
        send(name, data)
    }
    onTheme(data)
  })

  // After the page's own first paint, so the capture shows at once and the app's download waits its turn.
  const load = () => {
    frame.src = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/demo/index.html?${new URLSearchParams({ theme: theme() })}`
    stage.append(frame)
  }
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(load, { timeout: 2000 }) : setTimeout(load, 300))
  if (document.readyState === 'complete')
    idle()
  else
    addEventListener('load', idle, { once: true })

  return {
    showTheme: theme => send('talari.showTheme', { theme }),
    sendMessage: text => send('talari.sendMessage', { text, new: true }),
  }
}

/** A posted theme's token in its appearance, its `var(--token)` references followed. */
export function tokenOf(theme: PostedTheme, name: string): string | undefined {
  const tokens = theme[theme.appearance]
  let value = tokens[name]
  for (let depth = 0; value?.startsWith('var(--') && depth < 4; depth++)
    value = tokens[value.slice(6, -1)]
  return value
}
