<img src="brand/talari-icon-macos.png" width="96" alt="">

# Talari

A native desktop client for [Hermes Agent](https://github.com/NousResearch/hermes-agent) gateways, built with
[Native Shell](https://nsh.dev). It connects to a gateway that is already running, on this machine or on a server,
and gives you its conversations in a small native window: streaming replies, tool calls and approvals.

Talari is a third-party client. It is not made by or affiliated with Nous Research.

## Status

Early. What works today:

- connecting to a gateway with its address and session token, reconnecting when the connection drops
- listing stored conversations, grouped by date, opening one, starting a new one
- searching conversations, archived ones included, and paging through long lists
- renaming, archiving and deleting a conversation
- streaming replies with Markdown and code, reasoning, tool calls
- attaching images and files to a message, by the picker, a drop or a paste
- answering command approvals and the agent's questions, stopping a running turn
- picking a conversation's model and reasoning effort, and seeing its context and cost

Not yet: profile picker, settings.

## Install

Download the DMG of the [latest release](https://github.com/joris-gallot/talari/releases/latest) and drag Talari to
Applications. It runs on macOS, on Apple silicon and Intel; it is signed and notarized, and it updates itself
(Talari > Check for Updates…).

## Connect to your gateway

Talari speaks to the gateway's Webapp listener (`hermes webapp`, port 9120 by default) over its WebSocket API. You
need two things:

- **The address.** On the same machine, `http://127.0.0.1:9120`. For a gateway on a server, forward the port over SSH
  rather than exposing it (`ssh -N -L 19120:127.0.0.1:9120 you@server`), then use `http://127.0.0.1:19120`.
- **The session token.** On the server: `cat ~/.hermes/webapp/session-token`.

The token is kept in your system's credential store (the macOS Keychain, the Windows Credential Manager, the Secret
Service on Linux), never in a file. Rotating it on the server (`hermes webapp --sign-out`) disconnects Talari until you
paste the new one.

## Develop

You need the [`nsh` CLI](https://nsh.dev), 0.11 or later, and a [Rust toolchain](https://rustup.rs) for the app's
native module in `ext/`. No Node is needed.

```sh
nsh run            # the app, with hot reload
nsh check          # type check
nsh build          # bundle, and read its warnings
nsh test           # headless tests
```

To work on the UI without a real gateway, run the fake one and connect to `http://127.0.0.1:19777` with any token:

```sh
python3 dev/mock-gateway.py
```

## License

MIT. The icons are [Lucide](https://lucide.dev) (ISC), see `ui/icons/LICENSE`.
