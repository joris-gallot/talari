/// <reference types="astro/client" />

// CSS-only font packages imported for their side effects; no shipped type declarations.
declare module '@fontsource-variable/*'

// The skins import the app's types from NSH, which the site does not have.
declare module 'nsh' {
  export interface ImageAsset { url: string }
}
