// What the page says, shared with what it tells machines: llms.txt and its JSON-LD.
import { download, hermesAgent, license, releases, repository } from './site'

export const title = 'Talari, a native Mac app for Hermes Agent'
export const description = 'Talari connects to your Hermes Agent gateway and shows every agent, its conversations, tool calls and approvals in one native window.'
export const requirements = 'macOS 14 or later'

export const features = [
  ['All your agents in one sidebar', 'Every Hermes profile and its conversations, searchable, each with its avatar.'],
  ['Replies as they stream', 'Markdown, reasoning, tool calls and their diffs, subagents, and the plan as Hermes checks it off.'],
  ['You stay in control', 'Approve commands, answer questions, steer or stop a turn, retry, edit or branch from any answer.'],
  ['Scheduled tasks', 'What Hermes runs on its own lands in an inbox, with a notification when it ends.'],
  ['Agent Settings', 'Each agent\'s model, personality, skills, tools, MCP servers, memory and usage.'],
  ['Voice', 'Dictate a message, hear a reply in its agent\'s voice.'],
] as const

export const skins = 'Talari wears skins, and so does this page. Ciel, Rivage and Plume come with the app. Install the Talari Skins skill on an agent, then ask it for one of your own.'
export const skinsPreview = 'The skin shows in the reply with a live preview. Nothing changes until you press Apply.'

export const galleryIntro = 'A skin changes Talari\'s colors and what lies behind the conversation: a picture, a video or a shader that follows the hour and what the agent is doing. Download one and add it in Settings, Appearance, or paste its link in Add from Link.'
export const galleryShare = [
  'Ask your agent for a skin, or write one by hand.',
  'In Settings, Appearance, pick it and press Export. The .talari-skin file carries its pictures and videos.',
  'Open a pull request adding the file to skins/gallery, or an issue with the file attached.',
] as const

export const steps = [
  ['Start the Webapp on the machine Hermes runs on.', 'hermes webapp'],
  ['On a server, pick SSH in Talari and type the server: it connects with your SSH key and reads the token there. Try the key first.', 'ssh you@server'],
  ['Or paste the session token in Talari, which finds it itself on the same Mac. It stays in your Keychain.', 'cat ~/.hermes/webapp/session-token'],
] as const

export const disclaimer = 'Talari is a third-party client for Hermes Agent. It is not made by or affiliated with Nous Research.'

export function llmsText(origin: string): string {
  return `# Talari

> Talari is a free, open-source (MIT) native macOS app for Hermes Agent, the open-source AI agent by Nous Research. It connects to a Hermes Agent gateway and shows every agent (a Hermes profile), its conversations, tool calls and approvals in one window.

${disclaimer} It needs ${requirements} and a Hermes Agent running on the same Mac or on a server.

## What it does

${features.map(([name, text]) => `- ${name}: ${text}`).join('\n')}

## Skins

${skins} ${skinsPreview}

Skins people share are on [the Skins page](${origin}/skins), each a .talari-skin file to download or add from its link.

## Connect it to a gateway

${steps.map(([text, command], index) => `${index + 1}. ${text.replace(/\.$/, ':')} \`${command}\``).join('\n')}

## Links

- [Website](${origin}/): the page this file summarizes
- [Skins](${origin}/skins): skins to download, and how to share one
- [Download for macOS](${download}): the latest release's DMG
- [Source code](${repository}): MIT licensed
- [Releases](${releases}): every version and what changed
- [License](${license})
- [Hermes Agent](${hermesAgent}): the agent Talari connects to
`
}
