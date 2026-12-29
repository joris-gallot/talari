// @ts-check
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://talari.dev',
  trailingSlash: 'never',
  server: { port: 5196 },
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
    // The skins, theme.json and the brand come from the app beside the site.
    server: { strictPort: true, fs: { allow: ['..'] } },
  },
})
