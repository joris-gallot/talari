# Talari

A desktop client for Hermes Agent gateways, written in TSX on Native Shell (NSH). Desktop is the only target for now.

## Read first

- The `nsh` and `nsh-design-guides` skills (or https://nsh.dev/llms.txt): NSH is not React. Components run once,
  bindings follow the signals they read, `List` cells are reused.
- `.nsh/types` is the authority on what exists. Never invent an API.
- `DESIGN.md`: tokens, sizes and the motion inventory of each screen. Update the inventory before changing a screen.

## Layout

```text
App.tsx          shell: one window, connect page or workspace
menu.ts          the menu bar
pages/           ConnectPage, WorkspacePage, SettingsWindow (the Settings window, ⌘,: its pages in settings/, one file each, Shortcuts among them),
                 AgentsWindow (Agent Settings, ⇧⌘A)
components/      app-aware pieces: Sidebar, Conversation (its messages), Composer (what is written under them), ChatRows, AskCard (a secret or sudo password asked), ConnectionCard (what the agent asks to install or connect, a row per target), Notices (Hermes' notices above the composer), SessionControls (the conversation's goal, loop and heartbeat above the composer), SignIns (the agent's expired sign-ins to providers above the composer), SkinCard (a skin Hermes writes in a reply), ProfilePickers, NewAgentDialog,
                 Updates (the window bar's button and popover: Talari, Hermes and each agent's skills to update),
                 MoreSkins (Appearance's More Skins: the skins shared on talari.dev, added in one press),
                 Palette (the command palette, ⌘K, over the main window),
                 ComposerControls (under the composer: its folder, model and usage), ConversationActions (a conversation's menu and dialogs),
                 panel/ (the panel beside the conversation, a file each: Panel, its tabs and the view each shows; Launcher;
                 Files, with a file's tab; Changes, with a file's diff; Versions, a file's history; Processes; and parts,
                 the header, loading, failure and empty states they share),
                 ConnectFields (a gateway's address and token, or its server over SSH: the connect page's and Add Gateway's),
                 LocalHermes (On This Mac: the Hermes whose token is on this Mac, in one press, on the connect page and Settings' Gateway),
                 ConnectionStatus, ModelChooser, Backdrop, SkinSprites (a skin's sprites, standing on its background), SkinEmblem (a
                 skin's emblem in dots, over an empty conversation), and Agent Settings'
                 sections: AgentGeneral (with the agent's voice, and its Reactions and Checkpoints switches), AgentPersonality, AgentTools (Skills, Tools and MCP Servers, one switch section), ToolProviders (a toolset's providers: the line under its switch, and the dialog that picks one, with its keys, setup and model),
                 SkillsHub (the Skills section's Hub tab), AgentMemory, AgentSchedules, AgentUsage
store/           connection (the gateways kept, each connected and reconnected on its own, each token in the keychain,
                 one reached over SSH through its tunnel, and the Hermes on this Mac, offered when its Webapp's token is
                 in `~/.hermes/webapp`),
                 tunnels (the SSH tunnels of the gateways reached over SSH: the server's Webapp and token read with the
                 system's ssh, a tunnel from a local port of 19200-19299 to it, opened again once it ends, and ending with the app,
                 even killed: ssh reads the app's pipe),
                 sessions (the sidebar's list, every gateway's merged with its own pages, its profile filter),
                 inbox (every agent's scheduled task runs, for the sidebar's Inbox: read again as conversations move, marked read as opened), chat (open conversation, its profile, its turns,
                 the reactions left on its messages, the messages queued after its turn),
                 reactions (whether each agent sees the user's reactions and reacts itself, its config's `display.message_reactions`),
                 config-switch (a yes or no of each agent's config for a switch in Agent Settings: read, changed at once, back if refused),
                 commands (a `/` line: its completions, run by Talari or the gateway),
                 thread (what the reader does in the open conversation's rows: disclosures opened, a passage to quote, an answer being
                 written, the tasks a schedule card keeps),
                 connections (the open conversation's manage_connections cards as the user answers them: the credentials
                 typed, in memory only and dropped once sent, the answers on their way, and a refusal),
                 notices (Hermes' notices by the gateway and session that sent them, replaced by key, gone after their time,
                 withdrawn, from one session or all of their gateway's, or dismissed),
                 provider-auth (the open conversation's agent's sign-ins to OAuth providers: read, followed through
                 Hermes' news of them, checked again, a stale one's card dismissed until it changes),
                 controls (the open conversation's goal, loop and heartbeat: read as it runs live, followed through
                 their updates, paused, resumed, cleared or stopped),
                 subagents (the open conversation's subagents at work: stopped, handed a message, and the end of their live
                 transcripts read while their card is open),
                 asks (the sudo passwords and secrets the agents ask for, answered once),
                 desktop-ui (Hermes Desktop's own tools played in the open conversation: a pane or a file shown in the
                 panel, set_theme's appearance),
                 export (the open conversation saved as a Markdown file where the user picks),
                 plan (Hermes' plan for the open conversation's turn), following (the conversations the window follows, each with its profile, and their events),
                 updates (what has a newer version, in the window's Updates: the app, from the GitHub releases, Hermes
                 on the gateway's machine, followed through its restart, and each agent's talari-skins and hub skills,
                 checked and updated), workspace (the sidebar's and the panel's widths and
                 visibility, kept between launches, and search, for the menu bar),
                 panel (the panel's tabs, each conversation's own: Files, files open, Changes, diffs open, Processes, files'
                 histories, or none selected and the launcher shows),
                 files (the open conversation's folder on the gateway's machine: its folders read as they open, a file's
                 preview, a file downloaded where the user picks),
                 changes (what the open conversation's git repository changed: the repository holding its folder, the files
                 changed since the last commit, each one's diff),
                 checkpoints (Hermes' checkpoints: whether each agent keeps them, a switch, and what the open conversation's
                 agent changed since the oldest checkpoint of its folder),
                 versions (a file's versions that the open conversation's checkpoints keep: read, compared with the file,
                 and one put back),
                 processes (the open conversation's background processes: read every 2 s while Processes shows, a process's
                 output opened, a process stopped),
                 composer (the next message's attachments), uploads (the drafts' attachments, uploaded as they are attached,
                 one after the other on each gateway, for the send to name),
                 history (the messages sent before, brought back with Up and Down: the open conversation's, then its
                 agent's prompt history on the gateway, which each message sent joins), media (stored images read back from the gateway),
                 dictation (the system's speech recognition writing into the draft), speech (a reply read aloud by its
                 agent's voice, piece by piece, from files in the app's data, and as a preference each reply of the open
                 conversation as its turn ends),
                 voice (each agent's voice, read from its config, an Edge voice picked, and heard),
                 activity (what each conversation the window follows is doing, for the sidebar and the Dock),
                 notifications (chimes, and the system's notifications while the app is not in front),
                 quickaccess (Talari from any app: its menu bar icon and menu, the global shortcut, opening at login),
                 settings (the preferences, kept between launches, and which Settings page shows),
                 palette (the command palette: what it offers for the query, the gateways' search of every agent's
                 conversations, and what an entry runs),
                 shortcuts (the menu bar's commands and their keyboard shortcuts: the defaults, the user's changes kept
                 between launches, the ones refused, and `bindCommand`, a command's keys bound in a window),
                 appearance (the theme shown: Talari's, the Hermes skin of the open conversation's agent, or a Talari skin),
                 skins (the Talari skins offered, shipped or added by the user and kept in the app's data, and the moment they
                 follow: hour, season, what the agent is doing),
                 gallery (More Skins: talari.dev's index of the skins people share, read as it opens, each added from its
                 link and picked),
                 stir (what a skin's shader hears besides the clock: the pointer over the main window, the user typing,
                 the open conversation's reply coming in and its end, the time its agent spent working, as animated values),
                 backdrop (the main window's ground: a background picture, a file in the app's data, else the skin's, else the
                 desktop through Frosted Glass, and its veil),
                 profiles (the gateway's Hermes profiles: roster, pictures, colors, and the changes made to them),
                 agents (the Agent Settings window: whether it shows, its agent and section, its tree, the personalities being edited),
                 tools (what each agent can use: its skills, toolsets and MCP servers, switched one by one, and the
                 talari-skins skill the app ships, installed or updated on an agent through the gateway),
                 hub (Hermes' skills hub for each agent: what it offers, a search of its sources, a skill's details and
                 scan, and installs and removals followed until Hermes is done),
                 usage (each agent's usage over the period Agent Settings shows, read from the gateway),
                 context (what fills the open conversation's context window, read as its usage details open),
                 schedules (each agent's scheduled tasks: read, paused, run now, made, changed and removed on the gateway),
                 memory (each agent's memory, about the user and its notes: read, each entry changed or removed, or all forgotten),
                 eventlog (the gateway's raw events of the open conversation, written to the app's data for debugging, only
                 when an `event-log` file there names its agent),
                 requestlog (each request to the gateway, its method or route, sizes and timings, never its words, written
                 to the app's data for debugging, only when a `request-log` file is there),
                 keyed (values by key and the reads that fill them, fenced, and `load`, a value read from the gateway, and why its
                 read failed: the stores above keep theirs in it), agent-scoped (what a store keeps for each agent: dropped with it and with the
                 gateway, and after a reconnection still shown but read again when next asked for),
                 emitter (a store's listeners: `on` to hear its news, `emit` to tell them),
                 bridge (the page around the web demo, its `host`: the theme shown, posted as it changes, and the page's asks)
gateway/         agent.ts (`Agent`, a profile of one gateway, and `Profile`, a profile's bare name),
                 ssh.ts (a gateway reached over SSH, kept as `ssh://you@server`: the server typed, the arguments that read
                 its Webapp and token and open the tunnel, what `hermes webapp --status` and ssh's failures say),
                 protocol.ts (types, address parsing, `RpcMethods`: each request's params and result),
                 hermes-contract.ts (generated: the part of Hermes' own contract Talari speaks, at the version tested,
                 which hermes-contract.test.ts checks protocol.ts against),
                 events.ts (the gateway's events, decoded once as they arrive), client.ts (JSON-RPC over WebSocket), transcript.ts (pure reducer),
                 rest.ts (`GatewayRest`: the Webapp's REST routes for one profile, `agentApi(agent)` in the stores),
                 decode.ts (reading what the gateway sends: each value checked for its shape, else a neutral one),
                 results.ts (each request's result, decoded once as it arrives: a field of another type left out, an
                 answer without what the request is for refused as `malformed`; also the snapshot, info, usage and skins
                 events carry),
                 requestlog.ts (what the request log keeps of a request: method or route without its query, sizes, timings,
                 outcome, the requests waiting before it),
                 errors.ts (a gateway's refusal, over the socket or HTTP: one `GatewayError`, `refusalText`, the line a user reads, and `refusalClause`, the reason after a colon),
                 markdown.ts (a reply's prose: its fenced code blocks cut out, for speech and notifications),
                 attachments.ts (what a message attaches, as sent and as read back),
                 files.ts (a conversation's folder as the panel shows it: entries, a file's preview, `@file:` references),
                 changes.ts (what a conversation's git repository changed since its last commit: the files, their kinds and
                 counts, a file's diff), checkpoints.ts (Hermes' checkpoints: an agent's switch in its config, and what
                 `rollback.session_diff` answers, its diff cut into files, and a file's versions, compared and restored), processes.ts (the background processes a conversation's agent started: their state,
                 output, how a stop went), staging.ts (attachments handed over before the prompt: uploaded over HTTP beside the socket, else on it, files then staged in the session),
                 admissions.ts (the messages Hermes admitted and has not settled: one whose turn a restart lost, to let go or send again),
                 queue.ts (the messages queued with Option-Return during a turn, to run as their own turns after it, and what each offers),
                 attention.ts (what of a conversation's events is worth a notification),
                 tasks.ts (Hermes' plan for a turn, from the todo tool),
                 connections.ts (Hermes' manage_connections card: an operation's targets, their states and the credentials
                 they ask for, and what a row's answer sends),
                 notices.ts (what Hermes says outside the messages: its notices, and what its background review of a turn saved),
                 wait.ts (what Hermes' live status line says of a long wait on the model, its spinner's words left out),
                 provider-auth.ts (an agent's sign-in to a provider it reaches over OAuth: where it stands, the command
                 that signs in again, whose login it is),
                 controls.ts (Hermes' session controls: a conversation's goal, loop and heartbeat, where each stands,
                 the actions offered on them and what an action answers),
                 asks.ts (what the gateway asks the window outside a turn's messages: a sudo password, a skill's secret),
                 desktop-ui.ts (Hermes Desktop's own tools, which Hermes offers Talari's conversations: the panes and files
                 they show, set_theme's values and what Talari answers them),
                 tool-output.ts (what a tool call's card shows opened: its input, output, diff, and why it failed),
                 bridge.ts (Hermes' `tool_call` bridge: the tool a call runs through it, shown as its own),
                 subagents.ts (a delegate_task call's subagents: from its goals, its result and the subagent.* events, and the end of
                 a subagent's live transcript),
                 suggestion.ts (the message Hermes expects next, offered in the empty composer),
                 history.ts (the messages Up and Down bring back in the composer, and where the walk stands),
                 reactions.ts (emoji reactions on messages, Hermes' Tapbacks: one per author, read from rows and events, a press, and the agent's switch),
                 slash.ts (slash commands: a line read as one, the completions offered, what running one answers),
                 workdir.ts (a conversation's working folder: typed paths, the folders `complete.path` lists, refusals),
                 sessions.ts (stored conversations as the sidebar lists them: titles, pages, search, ages, date groups, the list's rows,
                 and `ConversationRef`, a conversation with its profile, what opens one),
                 inbox.ts (Hermes' inbox: the runs of its scheduled tasks, which ended since the last list),
                 export.ts (a conversation as Markdown: its messages, replies and their tools, and the file's name),
                 profiles.ts (the default profile, the one a new conversation starts on, and how each is named and colored),
                 tools.ts (an agent's skills, toolsets and MCP servers as Agent Settings shows them),
                 hub.ts (Hermes' skills hub: its skills, a search's answer, a skill's preview and scan, what an action ended with,
                 the skills with a newer version),
                 hermes-update.ts (Hermes updating itself on the gateway's machine: its check, its update's wait for the
                 running work and the gateway's restart, and how it ended),
                 updates.ts (what the window's Updates says: the skills to update, those Hermes kept, when it checked,
                 and the choices NSH's update window keeps),
                 usage.ts (an agent's usage over a period: totals, each day, its models and tools),
                 context.ts (what fills a conversation's context window, by part, as Hermes estimates it),
                 speech.ts (what of a reply is read aloud, in which pieces, and the audio the gateway sends back),
                 voice.ts (an agent's voice in its config: the provider, the Edge voices offered, and Listen's sentence),
                 schedules.ts (an agent's scheduled tasks, Hermes' cron jobs: their state, next run, and what an edit sends),
                 memory.ts (an agent's memory: USER.md and MEMORY.md entries from the learning graph, and Hermes' refusals),
                 skin.ts (a Hermes skin as Talari's theme tokens), color.ts (OKLCH and WCAG contrast for it),
                 skin-format.ts (a Talari skin, `talari-skin/1`: palettes, background and its sprites, variants by moment, read and checked),
                 skin-package.ts (a `.talari-skin` file: the skin's JSON with its pictures and videos, gzipped; sprites keyed as kept),
                 skin-blocks.ts (a reply's `talari-skin` code blocks, cut out of its Markdown and read as skins without files),
                 gallery.ts (talari.dev's index of the skins people share, `talari-gallery/1`, as More Skins lists them),
                 scripted.ts (a scripted gateway for tests, and its REST routes: store tests adopt both with `adoptGateway`)
ui/              styled controls over nsh/base: features import from ui/ only; classes.ts names the class strings they share;
                 CommandPalette, the palette's search field and sections over nsh/base's Command;
                 FileTree, CodeView, ChangeList, PatchView, ProcessRow, VersionRow and PanelTabs, the panel's tree, read-only
                 code, changed files, a file's diff, a background process, a file's version and tabs; ControlCard, the
                 session controls' card and rows;
                 keystroke.ts, a key press as a keystroke (`shift+mod+e`), read by ShortcutField, the field recording one
theme.json       every color, radius and size token, light and dark
skins/           the Talari skins shipped with the app: Ciel, Rivage and Plume, a folder each with its WebP pictures;
                 wgsl.ts, Talari's own WGSL for skins (`treatment`, the dots and fade it draws a background through,
                 and `emblemDots`); shipped.ts (a skin with its pictures, as the store reads it); gallery/ holds the
                 skins talari.dev's Skins page offers, one .talari-skin file each (a PR adds one): gallery/make.py packs
                 Dunes from its folder and Horizon from demo/horizon.ts
skills/          talari-skins, the Hermes skill that teaches an agent to theme Talari (a Hermes skin, or a talari-skin block);
                 the app ships it and writes it to an agent (Agent Settings, Skills): bump its `version` when it changes
ext/             talari-native, the app's Rust (an nshm): Secrets, the system's credential store, Wgsl, nsh-core's
                 compiler checking a skin's shaders (the views only log what it refuses), and Picture, a sprite's flat
                 background made clear as its skin is kept, and a photo attached (HEIC...) drawn again as a JPEG by
                 macOS' ImageIO; in a browser Secrets refuses and Picture keys and draws nothing
dev/             mock-gateway.py, a fake gateway for UI work; hermes/, a real Hermes gateway in Docker for tests
                 (Testing against a real gateway, below): gateway.sh drives it, compose.yml, ssh.Dockerfile and
                 sshd.sh (an SSH server in front of it, as a user's server), fake-model.py (the
                 scripted model behind it), scenarios.tsx (the tests), throttle.py (a slow link, one uplink for all its connections), photos.py
demo/            the web demo (The web demo, below): gateway.ts (`DemoGateway`, a scripted gateway over the client's
                 `Transport` and `fetch`), scenario.ts (its agents, conversations, Inbox and the turns a message plays),
                 horizon.ts (the skin an agent makes on request), start.ts (loaded on the web only, it connects to it),
                 host.js (nsh.json `web.host`: the page framing the demo, over postMessage, and its query as `host.params`)
sounds/          the chimes (a reply, an approval or a question, a failure), drawn by sounds/make.py
scripts/         release.sh: the signed, notarized DMG of a release; hero.sh: the README's hero and skins, and talari.dev's
                 posters and link preview, captured against the mock; demo-video.sh: a demo video of the app, filmed on
                 this Mac against the mock, with its helpers in demo/; hermes-contract.py: gateway/hermes-contract.ts
                 from the contract hermes-agent generates, at the tag dev/hermes/compose.yml runs
brand/           the logo, the app icon (Talari.icon), the DMG's background and talari.dev's icons, all drawn by brand/make.py
website/         talari.dev, an Astro page with its own pnpm lockfile: it reads skins/ and theme.json at build time and
                 wears the skin picked (colors, and the skin's ground drawn in dots by src/lib/ground.ts, a WebGL port of
                 `treatment`); src/assets/posters/ holds the window under each theme, light by day and dark at dusk,
                 resized for each screen at build (src/lib/posters.ts), shown on phones and until the live app, framed
                 over them on a computer (src/lib/demo.ts), runs; public/demo/
                 is that app, packaged by scripts/demo.sh and kept out of git; public/og.png, the link preview, is drawn
                 by scripts/og.sh from the Ciel poster; /skins offers skins/gallery's files (src/lib/gallery.ts reads
                 them at build), each at /skins/<id>.talari-skin for Add from Link, over the window under it
                 (src/assets/gallery/), and /skins/index.json lists them for the app's More Skins (gateway/gallery.ts
                 reads it): its shape changes with both
```

## Rules

- `TODO.md` lists ideas for later, one line each: remove the line in the change that does it.
- Colors come from `theme.json` tokens (`bg-primary`, `text-muted-foreground`, `bg-foreground/5`). No hex, rgb or
  palette classes in components. A missing role is added to the theme first.
- Features never import controls from `nsh/base` and never style controls: add a variant to `ui/` instead.
- Icons go through `ui/Icon` (Lucide SVGs in `ui/icons/`). No text glyphs or emoji as icons. Two pictures are the
  exceptions: model providers' logos, `ui/ProviderLogo` (LobeHub SVGs in `ui/logos/`, brand colors kept, black ones
  tinted), and Hermes' own app icon, `ui/HermesIcon` (in `ui/logos/` too, its light or dark one by the appearance).
- A Hermes profile is an "agent" in everything the user reads (labels, menus, accessibility names); the code and the
  protocol keep Hermes' word, `profile`.
- Stores keep their signals private and export readers and commands. Pages read the store; they do not reach into
  each other.
- Per-item state of a `List` row lives in data keyed by id, never in a signal created in the row.
- A JSX ternary is made again each time a signal it reads changes, its branch included: a component with its own
  motion or state (`Spinner`, `IconSwap`, `SkinGround`, a field) is chosen with `If` instead, or with a `computed`
  condition when what it reads changes often (a streaming item, a polled status).
- The gateway protocol subset lives in `gateway/protocol.ts`. The reference is hermes-agent's contract, generated from
  `tui_gateway/contracts/` into `apps/shared/src/gateway-contract.generated.ts`: `scripts/hermes-contract.py` keeps
  the part Talari speaks in `gateway/hermes-contract.ts`, and `gateway/hermes-contract.test.ts` fails the type check
  when protocol.ts sends a param Hermes does not take (it refuses an unknown key) or reads a field it no longer
  declares, or a `null` it does not expect; `events.ts` and `asks.ts` switch on its names. Run the script again with
  each new Hermes tested, and after adding a method to `RpcMethods`. Prompts and interrupts use the live session id
  from the snapshot, lists and resumes the stored one. Interrupts and approvals carry the latest
  `execution_generation`. A reconnection as the open conversation's turn runs reads back what the socket missed
  (`session.events.since`, from the last event's `seq` shown) onto what it shows, each event shown once: the session
  authority's snapshot holds no word of a reply being written. Nothing the gateway sends is trusted for its type: a method added to `RpcMethods` needs its
decoder in `gateway/results.ts` (the type check says so), and a REST route reads its answer, `unknown`, through
`decode.ts`. One token socket serves every profile: each conversation has its agent, fixed once created,
  and every session request names its profile in `profile` (`routedParams`), `default` included; REST routes take it
  as `?profile=`. The sidebar lists `GET /api/profiles/sessions`, whose rows name their profile; search is per profile,
  so it fans out.
- An agent is a profile of one gateway: `Agent` (gateway/agent.ts), `profile@gateway`, the gateway a kept one's id.
  What Talari keeps by agent is keyed by it, a conversation (`ConversationRef`), a sidebar row (`ListedSession`) and an
  Inbox run carry it, and its requests go by it: `agentRequests(agent)` and `agentApi(agent)` (store/connection.ts),
  `null` while Talari has no connection to its gateway; `gatewayApi(id)` serves the routes of no agent. What a gateway
  sends names a bare profile: `agentOn(gateway, profile)` makes it an agent of that gateway, the profile its socket
  serves standing for a missing one (Hermes' default is `defaultProfileId`), `agentOf(profile)` one of the first
  gateway connected (a fallback), and `profileOf(agent)` gives it back. A
  field holding a bare profile is a `Profile`, which an `Agent` does not type-check as, so one cannot take the other's
  place; an `Agent` and a profile name still compare without a type error, so compare agents with agents.
- Talari stays connected to every gateway it keeps (`gatewayIds()`), each socket reconnecting on its own, and the
  window shows them all as one: the sidebar merges their conversations (each gateway's list paged on its own, a row
  waiting until the gateways with more pages have loaded what comes before it), the Inbox, search, pickers and Agent
  Settings list every gateway's agents, an agent's name gaining ` · Gateway` only where two gateways' agents share it,
  and Updates offers each gateway's Hermes. `onGatewayEvent`, `onGatewayReady` and `onGatewayForgotten` name the
  gateway: a listener acts on that gateway's agents and conversations only (`gatewayOf`, `keyOfGateway`), as a
  reconnection or a removed gateway leaves the others alone. A gateway is one Hermes: one reached at another address
  than a kept one's (its server over SSH, a tunnel) is refused as it connects, its handshake naming the same
  `replay_epoch`, the process's, as the kept one's (`SameGateway`). What the window holds (drafts, the panel, lists) starts
  over with `onDisconnected`, once no gateway is left connected and the connect page shows.
- Declaring `capabilities` in `nsh.json` restricts everything else: a new capability (files, notifications...) must
  be added there, and checked on a real target since headless tests do not enforce all of them.
- The gateway token lives only in the system's credential store (`Secrets` from `talari-native`), under the app id and
  the gateway's origin; the app's storage keeps the origin. A gateway reached over SSH keeps none: its token is read on
  its server each time its tunnel opens, and held in memory. Talari runs the system's `/usr/bin/ssh` (nsh.json's
  `process`, with `SSH_AUTH_SOCK`), never prompting (`BatchMode`), a new host trusted (`accept-new`), its destination
  checked before it becomes an argument.
- The `id` in `nsh.json` is the development one (`dev.jorisgallot.talari.dev`), so `nsh run` keeps its data apart from
  the installed app's. A release is packaged with `--id dev.jorisgallot.talari` by `scripts/release.sh` (see Releases).

## Verify

```sh
nsh check && nsh build && nsh test
```

A change to `website/` runs `pnpm lint && pnpm typecheck && pnpm build` there instead (`pnpm lint:fix` formats it), as
CI's `website` job does; CI skips the app's `check` job when only the website changed. Its dev server runs under portcall
(`portcall.json`): `portcall up website` serves it on :5196; never start it by hand. talari.dev is deployed by hand,
from the `Deploy website` workflow (`.github/workflows/deploy-website.yml`): the web demo packaged first
(`website/scripts/demo.sh`, with the wasm-bindgen CLI its fresh lockfile asks for), then an nginx image built from the
repository's root (`website/Dockerfile`, its context trimmed by `website/Dockerfile.dockerignore`), pushed to the
registry, and deployed by Dokploy.

A change to `ext/talari-native` also runs its own tests: `cargo test --manifest-path ext/talari-native/Cargo.toml`.

`nsh build` warnings are findings. CI (`.github/workflows/ci.yml`, its job `check`) runs the same three and the native
module's tests on Linux (Ubuntu 24.04), with the `nsh` that `NSH_VERSION` pins there (bump it with the local one), for
every push to `main` and every pull request; the `main` ruleset requires it before a pull request merges, and leaves
the repository's admin to push directly. A test of what only macOS does (talari-native's ImageIO) runs on macOS alone
(`platform()` from `os` says the host). Two jobs beside it are not required: `integration`, the real gateway's
scenarios (Testing against a real gateway, below) on Linux, and `native-macos`, the native module's tests on macOS,
only when it changes, as GitHub sometimes finds no macOS runner.

For anything visible, also look at it: `nsh test <file> --target macos` with
`app.screenshot(path)`, against `dev/mock-gateway.py` (`network: "live"` and a `storage` entry `talari.connection`
holding `{ "origin": "http://127.0.0.1:19777", "token": "x" }`), in light and dark. That token moves to the dev app's
real keychain on the first run, under the mock's origin only; headless tests stub `talari-native` (`modules`) instead.
The dev app is signed ad hoc, so its signature changes with each build and macOS can ask for the login password again
to read that item, even after "Always Allow". A macOS test stuck on the connecting spinner, with nothing on screen, is
usually waiting on that prompt: ask the user to answer it rather than debugging the app.

The README's pictures (`.github/assets/readme-hero-*.png`, the hero, and `readme-skins.png`) are redrawn by
`scripts/hero.sh readme`, talari.dev's posters (`website/src/assets/posters/`) and its `og.png` by `scripts/hero.sh site`,
the Skins page's windows (`website/src/assets/gallery/`) by `scripts/hero.sh gallery`, each skin added from its file
as a user adds it, all three by `scripts/hero.sh` (needs uv, the mock's port free, and `website/node_modules` for `og.png`). The hero plays a scene against a fresh mock for each
appearance, under Ciel with replies in bubbles, by day in light and at dusk in dark: a skin's hour comes from the
time zone each capture runs in (`TZ`). The skins' picture shows Talari's own look with Frosted Glass, Rivage and
Plume. `compose.py` lays the hero on Ciel's sky in dots, fading as the skin does (`scripts/demo/wallpaper.py`), and the
skins on a background it draws in Ciel's colors. The posters show the conversation the
demo opens under Talari's own look and each shipped skin, by day in light and at dusk in dark; `posters.py` clears the
shadow macOS bakes into their corners. Each capture sets `talari.capture` in
the app's storage so the window draws no system material (`compose.py` blurs the background under Frosted Glass); that
flag also shows the dictation microphone, which `nsh run`'s host hides. Redraw them when the workspace's look or a
shipped skin changes (a new shipped skin also needs its posters: add it to the list in `scripts/hero.sh`; a skin added
to skins/gallery, its window: `scripts/hero.sh gallery`, else the page shows its colors), and keep
the scene's conversations and agents in the mock.

`scripts/demo-video.sh [output.mp4]` films a demo video for posting (1920x1080, no sound, by default in
`.nsh/demo-video/`): the real app on this Mac, under Ciel by day, asks Atlas what it can do, then for a skin, and
applies the Rivage Atlas writes; the desktop around the window, a borderless window of `scripts/demo/backdrop.swift`
showing each skin's picture in dots, fades from Ciel's to Rivage's with it. The mock plays those turns
(`--unread-inbox` keeps the Inbox to two runs). It needs uv, ffmpeg, swiftc, the mock's port free and the terminal
allowed to record the screen; the window opens on the screen in front, a Retina one for a sharp film. Turn on Do Not
Disturb and leave the Mac alone for the minute it takes.

## Testing against a real gateway

The mock answers as Talari expects; a real Hermes gateway answers as Hermes does. `dev/hermes/gateway.sh` runs one in
Docker (OrbStack, whose host networking reaches the Mac's loopback; CI's `integration` job runs it on Linux), `nousresearch/hermes-agent` at the tag
`dev/hermes/compose.yml` pins (the Hermes version tested) or the image `HERMES_IMAGE` names, on a throwaway home in `.nsh/hermes` and a scripted model (`fake-model.py`, its keywords at its
top): no key, no real model, no data of the user's.

```sh
dev/hermes/gateway.sh up      # http://127.0.0.1:19130, ready in about 20 s
dev/hermes/gateway.sh test    # dev/hermes/scenarios.tsx against it, headless (more `nsh test` arguments after)
dev/hermes/gateway.sh reset   # a fresh home next time
```

`test` writes the scenarios' test file under `.nsh/hermes-tests`, with the gateway's address and token, so the usual
`nsh test` and CI never run them. It also opens a slow link to the gateway (`throttle.py`, 300 KB/s up, on 19133) and
writes heavy photos, for what only shows on a slow uplink, and a link that drops (`throttle.py` again, on 19134: it
cuts every connection once a turn's message holds `cut-the-link`, as the gateway takes one holding `lose-the-answer`
before its answer comes back, before one holding `drop-the-message` reaches it the second time it is said, and as the
gateway takes a queued message's control after one holding `lose-the-control`). An SSH server stands in front of the
gateway on 127.0.0.1:19135 (user `talari`, the gateway's uid, Hermes' home at `~/.hermes`): `test` signs in to it with
a key of its own (`.nsh/hermes-ssh`, through an ssh-agent it starts), and trusts its host key again first, as ssh
writes it in `~/.ssh/known_hosts` under `[127.0.0.1]:19135`. A bug that depends on what Hermes does (what it stores and
when, how it orders requests, its refusals) gets a scenario there first, failing, then the fix. Keep its ports clear
of 19120: a tunnel to the user's own gateway listens there.

## The web demo

In a browser (`platform.os === "web"`) Talari is its own demo: App.tsx loads `demo/start.ts` with `import()` instead
of restoring a connection, and adopts `DemoGateway`, played in the page (no network, no token). Three agents (Atlas,
Juniper, Scout) with their conversations, Inbox, schedules and usage; any message plays a short turn (reasoning, a
tool, a reply, a suggestion), one queued with Option-Return during a turn waits on the queue card and plays after it,
one asking for a theme or a skin streams a `talari-skin` block (Horizon, a shader of
hills under the sky of the hour) whose card applies it. What it does not play answers with empty lists or a refusal.
The Mac's parts are left out there: the keychain (`Secrets` is never called), the menu bar icon, the shortcut, opening
at login, updates, notifications, dictation, Frosted Glass, a background picture and Settings' General and Gateway
controls; Settings and Agent Settings are panels over the
main window, and a skin added lasts the visit.

Its launch parameters, `host.params` (the query of the frame's address, `/demo/index.html?theme=rivage`, through
`demo/host.js`): `conversation` picks the conversation it opens, a stored one's id (`s2`, the default) or `new` for an
empty one; `theme` the theme it shows, a value as `talari.theme`'s below, over the one saved. The page and the app talk
through `host` (`capabilities.host` grants `talari.*`), as `{ name, data }` messages between the frame and the page on
the same origin:

- `talari.theme`, posted by the app at launch and each time the theme or the appearance changes:
  `{ theme, name, appearance, light, dark }`. `theme` is `talari`, `hermes` (the open conversation's agent's skin) or
  a Talari skin's id (`ciel`, `rivage`, `plume`, `horizon`...); `name` its name (`Talari` for Talari's own);
  `appearance` `light` or `dark`; `light` and `dark` the theme's tokens in each appearance, by `theme.json`'s names,
  as CSS values (`oklch(...)`, `#rrggbb`, or `var(--token)` for one that refers to another).
- `talari.showTheme`, sent by the page: `{ theme }`, a value as above; another is ignored.
- `talari.sendMessage`, sent by the page: `{ text, new? }`. The message is sent once the demo is connected, in the open
  conversation, or in a new one with `new: true`.

`demo/web.test.tsx` opens the app on the web and drives the bridge. talari.dev frames it in its hero:
`website/scripts/demo.sh` packages it into `website/public/demo/`, run before the site's build or dev server shows it.
To package it by hand, with a `wasm32-unknown-unknown` toolchain for talari-native:

```sh
export AR_wasm32_unknown_unknown=$HOME/.rustup/toolchains/stable-aarch64-apple-darwin/lib/rustlib/aarch64-apple-darwin/bin/llvm-ar
export CC_wasm32_unknown_unknown=/usr/bin/clang
nsh package App.tsx --target web --out .nsh/out/web
```

The same variables serve `nsh test <file> --target web` (headless Chrome, `app.screenshot(path)` to look at a screen).
The web runtime's wasm-bindgen must match the CLI nsh runs: if packaging says they differ, pin the version in
`.nsh/rust/Cargo.lock` and `.nsh/rust-describe/Cargo.lock` to the CLI's rather than installing another CLI.

## Debugging

To see exactly what the gateway sends during a turn (a card missing, a turn that looks stuck), turn on the event
log: write the agents to follow, one per line, in an `event-log` file in the app's data
(`~/Library/Application Support/dev.jorisgallot.talari.dev/` for `nsh run`), then relaunch, as the file is read at
launch. The open conversation's raw events, when it belongs to one of those agents, go to `logs/events.jsonl` beside
it, one JSON object per line, the last 4,000 kept, the file started over at each launch. Delete `event-log` to turn it
off. Events carry the conversation's messages: name only test agents (`sandbox`), never one holding the user's own
conversations, and never commit or share the log.

To see what is slow (a conversation that takes long to open, a send that hangs), turn on the request log: an empty
`request-log` file in the app's data, then relaunch. Each request to the gateway, over the socket or HTTP, goes to
`logs/requests.jsonl` as it ends: its method (`session.resume`) or route without its query (`GET /api/sessions`), its
profile, the bytes sent and received, how long its frame took to leave (`writtenMs`: the time spent behind a larger
one) and its answer to come (`ms`), its outcome, and how many requests were still waiting as it was sent (`waiting`).
The last 4,000 are kept, the file started over at each launch. It holds no message, no search and no file: it can be
turned on against the user's own gateway, and shared. Delete `request-log` to turn it off.

## Releases

`scripts/release.sh` builds the version in `nsh.json` (bump `version` and `build` first): a universal app under the
release id, signed with Developer ID, notarized and stapled, in a DMG, and the update feed installed apps read (the
stapled app's archives, `latest.json` signed with the update key, and patches from the previous release), all in
`.nsh/release/<version>`. `--publish --notes <file>` then creates the GitHub release `v<version>` from a clean, pushed
`HEAD` with all of them; the notes (a few short lines for users) show in the update window, and the release page
shows them followed by the changelog link the script adds; nothing GitHub generates (no `--generate-notes`). Apps read `releases/latest/download/latest.json`, and talari.dev's
download buttons `releases/latest/download/Talari.dmg`: the DMG keeps that name, with no version.

The notes (`.nsh/release/notes-<version>.md`, kept out of the repository) cover every commit since the previous tag
(`git log v<previous>..HEAD`), not only the last ones: a `## What's new` section, then `## Fixes` when there are any,
one line each, written for users. They are signed into `latest.json`, so fix them before publishing: after, only the
GitHub page can change.

It needs the Developer ID certificate and a notarytool profile in the keychain (`talari-notary`, from an App Store
Connect API key of its own, or another one named by `NOTARY_PROFILE`), the update key
(`~/.nsh/keys/talari-update.secret` or `UPDATE_KEY`, whose public half is `updater.publicKey` in `nsh.json`), and
[uv](https://docs.astral.sh/uv/) for the DMG's layout. The update key is not in the repository and has no other copy:
lost, installed apps cannot take a new version until their users download it by hand.
