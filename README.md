<p align="center">
  <img src=".github/assets/icon.png" width="128" height="128" alt="Talari">
</p>

<h1 align="center">Talari</h1>

<p align="center">
  A desktop client for Hermes Agent gateways.<br>
  Native macOS app built with <a href="https://nsh.dev">Native Shell</a>.
</p>

<p align="center">
  <a href="https://github.com/joris-gallot/talari/releases/latest">Download</a> ·
  <a href="https://github.com/joris-gallot/talari/releases">Releases</a>
</p>

<p align="center">
  <a href="https://github.com/joris-gallot/talari/releases/latest"><img src="https://img.shields.io/github/v/release/joris-gallot/talari" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/macOS-14%2B-1C1D20?logo=apple&logoColor=white" alt="macOS 14 or later">
</p>

---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/readme-hero-dark.png">
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/readme-hero-light.png">
    <img alt="Talari under its Ciel skin, a painted sky drawn in dots, with a conversation about a failing backup timer: Hermes planned the fix and checked off each task, and the composer offers the next message. The sidebar lists the conversations of every agent, each with its avatar: one is working, one is done and one waits on an answer" src=".github/assets/readme-hero-light.png" width="900">
  </picture>
</p>

[Hermes Agent](https://github.com/NousResearch/hermes-agent) already runs on your machine or on a server. Talari connects to its gateway and gives you its conversations in a small native window: streaming replies, tool calls, and the commands it wants to run, waiting for your answer.

Talari is a third-party client. It is not made by or affiliated with Nous Research.

## What Talari does

- **Your conversations, in a sidebar**: grouped by date, searchable, archived ones included, to rename, archive or delete.
- **An inbox for scheduled tasks**: what Hermes runs on its own (cron jobs) lands at the top of the sidebar, unread until you open it, with a notification when a run ends. Reply to a finished run to carry on from it. Agent Settings lists each agent's scheduled tasks, to pause, run now, edit, remove or add.
- **All your agents together**: each Hermes profile is an agent, with its own model and conversations; the sidebar lists them all, each with its agent's avatar, or one agent's, and a new conversation starts on the agent you pick. Agent Settings (⇧⌘A) makes and deletes them, and gives each its name, picture, description, default model, personality, skills, tools and MCP servers, shows what each remembers about you and its work, to correct or forget, and shows what each spent over the last 7, 30 or 90 days: cost, tokens, by day, by model and by tool.
- **Replies as they stream**: Markdown and code, the agent's reasoning and each tool call, folded once the turn is done. A call opens onto its input, its output, the diff of the files it changed, and why it failed. Work handed to subagents shows as it goes, one line each: what it does, then its reply.
- **Voice**: dictate a message with your Mac's own speech recognition (⇧⌘D), and have any reply read aloud by its agent's voice, picked per agent in Agent Settings.
- **You stay in control**: approve or deny the commands Hermes asks to run, answer its questions, add to a turn while it works or stop it.
- **Its plan as it goes**: the tasks Hermes sets itself for a turn, checked off one by one.
- **Pick up where you left off**: the message Hermes expects next, taken with Tab; a draft kept per conversation; a passage of a reply quoted in one click; the last message retried, edited or undone; a new conversation branched from any answer.
- **Images and files**: attach them by the picker, a drop or a paste.
- **Model and cost at a glance**: pick a conversation's model and reasoning effort, see how much of the context it uses.
- **Knows when it needs you**: each conversation shows in the sidebar whether it is working, waiting on you, or done since you last looked, with a chime, and a notification while you are in another app.
- **Your look**: Talari's colors, your agent's Hermes skin, or a Talari skin whose background moves with the hour, the season and what the agent is doing; a picture of your own behind the conversations, as it is or drawn in dots; replies plain or in bubbles; a color per agent. Ask Hermes for a skin and it shows in the reply, ready to apply.
- **Built for the Mac**: a native window in light or dark, menu bar commands and shortcuts, the token kept in the Keychain, updates that install themselves.

## Download

Download the DMG of the [latest release](https://github.com/joris-gallot/talari/releases/latest) and drag Talari to Applications. It needs macOS 14 or later, on Apple silicon or Intel; it is signed and notarized, and it updates itself (Talari > Check for Updates).

## Connect to your gateway

Talari speaks to the gateway's Webapp listener (`hermes webapp`, port 9120 by default) over its WebSocket API. You need two things:

- **The address.** On the same machine, `http://127.0.0.1:9120`. For a gateway on a server, forward the port over SSH rather than exposing it (`ssh -N -L 19120:127.0.0.1:9120 you@server`), then use `http://127.0.0.1:19120`.
- **The session token.** On the server: `cat ~/.hermes/webapp/session-token`.

The token is kept in your system's credential store, never in a file. Rotating it on the server (`hermes webapp --sign-out`) disconnects Talari until you paste the new one.

## Skins

Settings > Appearance (⌘,) picks the theme:

- **Talari**: Talari's own colors.
- **Hermes Skin**: the skin of the open conversation's agent, as `hermes skin use` and `hermes skin set` change it, live.
- **A Talari skin**: Ciel, Rivage and Plume ship with the app: a painted sky and a pixel art coast drawn in dots that follow the time of day, and a glow in the agent's color that moves with its work, Talari's wing in dots over an empty conversation. Add others from a `.talari-skin` file (Add Skin, a drop on the Theme card, or Add from Link); `skins/examples/` has one to try. Remove an added skin from its tile's menu.

<p align="center">
  <img alt="Three Talari windows side by side: Talari's own colors over a blurred desktop, Rivage's pixel art lighthouse drawn in dots behind replies in bubbles, and Plume in dark, Talari's symbol in dots over a new conversation" src=".github/assets/readme-skins.png" width="900">
</p>

Hermes can write you a skin: a Talari skin in its reply shows as a card with a live preview, and nothing changes until you press Apply (or Save, to keep it for later). To teach it the format, install the Talari Skins skill on the agent from Agent Settings (⇧⌘A), Skills, or Settings > Appearance > Install Skill…. Talari writes it through the gateway and offers Update when it comes with a newer version. Then ask the agent, say, for "a Talari skin with an autumn forest that moves while you work".

The skill is `skills/talari-skins` in this repository: you can also copy it by hand into `~/.hermes/skills/` (or `~/.hermes/profiles/<name>/skills/` for another agent) on the machine the gateway runs on.

## Development

TSX on [Native Shell](https://nsh.dev), with a small Rust module in `ext/` for the system's credential store.

Needs the [`nsh` CLI](https://nsh.dev), 0.11 or later, and a [Rust toolchain](https://rustup.rs). No Node.

```sh
nsh run                     # the app, with hot reload
nsh check                   # type check
nsh build                   # bundle, and read its warnings
nsh test                    # headless tests: CI runs these three
python3 dev/mock-gateway.py # a fake gateway at http://127.0.0.1:19777, any token
```

`skills/talari-skins/SKILL.md` documents the `talari-skin/1` format for anyone writing a skin by hand; `skins/examples/make.py` packs a skin's folder into a `.talari-skin` file.

## License

[MIT](LICENSE). The icons are [Lucide](https://lucide.dev) (ISC), see `ui/icons/LICENSE`. The screenshot's background is a gradient by [Logan Voss](https://unsplash.com/photos/ADlIZa4mdHQ) on Unsplash.
