<p align="center">
  <img src=".github/assets/icon.png" width="128" height="128" alt="Talari">
</p>

<h1 align="center">Talari</h1>

<p align="center">
  A desktop client for Hermes Agent gateways.<br>
  Native macOS app built with <a href="https://nsh.dev">Native Shell</a>.
</p>

<p align="center">
  <a href="https://talari.dev">Website</a> ·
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

- **All your agents in one sidebar**: every Hermes profile and its conversations, searchable, each with its avatar.
- **Replies as they stream**: Markdown, reasoning, tool calls and their diffs, subagents, and the plan as Hermes checks it off.
- **You stay in control**: approve commands, answer questions, steer or stop a turn, retry, edit or branch from any answer.
- **Scheduled tasks**: what Hermes runs on its own lands in an inbox, with a notification when it ends.
- **Agent Settings**: each agent's model, personality, skills, tools, MCP servers, memory and usage.
- **Voice**: dictate a message, hear a reply in its agent's voice.
- **Skins**: Talari's colors, your Hermes skin, or a Talari skin that moves with the hour and with what the agent does. Ask Hermes for one and apply it from the reply.
- **Built for the Mac**: native, light and dark, the token in the Keychain, updates that install themselves.

## Download

Download the DMG of the [latest release](https://github.com/joris-gallot/talari/releases/latest) and drag Talari to Applications. It needs macOS 14 or later, on Apple silicon or Intel; it is signed and notarized, and it updates itself (Talari > Check for Updates).

## Connect to your gateway

Talari speaks to the gateway's Webapp listener (`hermes webapp`, port 9120 by default) over its WebSocket API. You need two things:

- **The address.** On the same machine, `http://127.0.0.1:9120`: Talari then finds the token itself and offers to connect in one press.
- **The session token.** On the server: `cat ~/.hermes/webapp/session-token`.

The token is kept in your system's credential store, never in a file. Rotating it on the server (`hermes webapp --sign-out`) disconnects Talari until you paste the new one.

For a gateway on a server, pick **SSH** on the connect page and type the server as you would to `ssh` (`you@server`, a host of your `~/.ssh/config`). Talari runs your Mac's `ssh` with your keys, reads where the Webapp listens and its token on the server, and keeps a tunnel to it open, reopened when the link drops. It never asks for a password: run `ssh you@server` once in Terminal first, with your key in ssh-agent or the Keychain. A host seen for the first time is trusted as Terminal would, a host whose key changed is refused, and the token is read again at each connection rather than kept. You can still forward the port yourself (`ssh -N -L 9120:127.0.0.1:9120 you@server`) and use `http://127.0.0.1:9120`.

More than one gateway, say one at home and one on a server? Settings > Gateway keeps them all, each connected: Add Gateway, and the sidebar lists every gateway's conversations together, Agent Settings every gateway's agents.

## Skins

Settings > Appearance (⌘,) picks Talari's colors, the Hermes skin of the open conversation's agent, or a Talari skin: Ciel, Rivage and Plume ship with the app, and others come from a `.talari-skin` file.

<p align="center">
  <img alt="Three Talari windows side by side: Talari's own colors over a blurred desktop, Rivage's pixel art lighthouse drawn in dots behind replies in bubbles, and Plume in dark, Talari's symbol in dots over a new conversation" src=".github/assets/readme-skins.png" width="900">
</p>

Hermes can write you one. In a new conversation, Ask for a Skin installs the Talari Skins skill on the agent if it lacks it (so does Settings > Appearance), then you ask, say, for "a Talari skin with an autumn forest that moves while you work". The skin shows in the reply with a live preview, ready to apply.

More skins are on [talari.dev/skins](https://talari.dev/skins), and in Settings > Appearance > More Skins, where one press adds one. To share yours, export it in Settings > Appearance and open a pull request adding the file to `skins/gallery`.

## Development

TSX on [Native Shell](https://nsh.dev), with a small Rust module in `ext/` for the system's credential store.

Needs the [`nsh` CLI](https://nsh.dev), 0.12 or later, and a [Rust toolchain](https://rustup.rs). No Node.

```sh
nsh run                     # the app, with hot reload
nsh check                   # type check
nsh build                   # bundle, and read its warnings
nsh test                    # headless tests: CI runs these three
python3 dev/mock-gateway.py # a fake gateway at http://127.0.0.1:19777, any token
```

`skills/talari-skins/SKILL.md` documents the `talari-skin/1` format for anyone writing a skin by hand; `skins/gallery/make.py` packs a skin's folder into a `.talari-skin` file.

## License

[MIT](LICENSE). The icons are [Lucide](https://lucide.dev) (ISC), see `ui/icons/LICENSE`.
