# Talari design

A quiet desktop client for a Hermes Agent gateway. The conversation is the product: chrome stays thin, neutral and
out of the way, and the primary, graphite with no hue, marks what you can act on next.

## Targets

Desktop first (macOS, Windows, Linux), one family with the web idiom: pointer and keyboard, compact controls,
persistent sidebar, hidden system title bar. Mobile and TUI are not targets yet; nothing here should block them
(semantic tokens, `ui/` controls, no hover-only actions).

## Foundations

- **Color.** Every color is a token of `theme.json`, light and dark. Neutrals share one warm hue (75) at very low
  chroma; surfaces step apart by lightness only (dark: sidebar 0.145 < background 0.165 < card 0.19 < popover 0.21).
  `primary` is graphite, no hue: the ink in light and the paper in dark, spent on the send button, switches, checks
  and picked choices. Links share the text's color and are underlined. The only hues are signals: `destructive` only
  for errors and refusals, `success` only for something finished (a tool call, a turn not seen yet), `warning` only
  for a conversation waiting on the user. Agents' avatars, when they have no
  picture, take one of six quiet hues (`profile-1` to `profile-6`) under a `profile-foreground` initial: names, not signals.
  An agent's color is the one picked for it (Agent Settings, General, kept with the agent where the Hermes app keeps
  it), shown as the nearest of the six, else given by the gateway's order. A Hermes skin, when picked (Settings, Appearance), lays its own background, text, primary
  and signals over these and derives the surfaces from its background with the same steps. A Talari skin (shipped with
  the app, or added from a `.talari-skin` file) does the same with its own palette, which can change with the time of day, the season and what the
  open conversation's agent is doing.
- **Material.** The main window has one ground, the `background`, or a picture the user picked (Settings, Appearance),
  else the background of the Talari skin picked (a color, a picture, or a shader drawing it, moving with the time of
  day, the season and the open conversation's agent, and, when it asks for them, with the pointer over the window, the
  user typing, the agent's reply coming in and its end, and a clock that runs only while that agent works; up to 12
  sprites, pictures the skin places on it, stand over it; a skin may draw all of it as a screen of dots, `halftone`,
  over a pale wash of itself on the palette's `background`, each dot kept within a lightness of that background so the
  text over it stays readable, and `fade` it into that background toward the window's bottom), covering the window under a veil of the `background` (the
  skin's own, 60% for a picture, until the user moves it); with Frosted Glass and no picture or skin background, the
  ground is the desktop behind the window, blurred by the system's HUD material (the one that tints it least in
  light: the under-window one is almost flat gray there), under that veil. What floats over it (the composer, the plan) is blurred, with `background`
  at 40% over the blur in light, 70% in dark, so the ground shows through it blurred. The bar and the sidebar blur
  the ground without the system material's tint (their blur is masked), under `background` at 20% (Settings' Sidebar and
  Bar), in light and dark; over the glass they are that wash alone, the system's blur under
  them (a blur of their own would draw them opaque), and the
  messages fade out as they pass under the bar. A shader draws at half the
  screen's pixels and 30 frames a second at most (a skin may ask up to 60), and stands still while Talari is not the
  active app and with Reduce Motion, which also holds the pointer, typing, reply and end signals at rest and the work clock where it is; one the GPU
  refuses leaves the skin's color. The window's bar, across its whole width, and the sidebar under it
  are a plain blur, the same whether the window is in front or not (Liquid Glass draws rims along a panel's edges,
  which read as stray lines, and goes flat in an inactive window). The composer and the plan, which float, are Liquid
  Glass from macOS 26, a blur before it, where the glass alone reads lighter than the ground. The conversation sits on the ground itself. The Settings window keeps the system's sidebar material
  (the `sidebar` color at 10% over it in light, 70% in dark); every other surface is opaque.
- **Borders over shadows.** Borders and inputs are the foreground at 7 to 12%. Shadows only on what floats over
  content: popups and the conversation's jump button.
- **Washes.** Hover and pressed fills are `foreground/5` and `foreground/10`; tool cards and code are `foreground/5`.
- **Type.** The platform UI font, monospace for code, tool names and identifiers (a gateway's address among them). Body 15/24 in messages, `text-sm`
  in chrome, `text-xs` for metadata. Weights 400 to 600.
- **Radius.** `radius` 8 for controls and popups, `radius-sm` 6 for small controls, `radius-lg` 12 for cards,
  `radius-bubble` 18 for the user's message, the agent's replies in Bubble (Settings, Appearance; the default) and the composer past one line (a pill on one).
- **Spacing.** Tailwind's scale only: 4 inside a control, 8 between related controls, 12 inside a group, 16 at panel
  edges, 24 between sections.
- **Sizes.** Buttons 24 (sm) and 32 (md), icon buttons squares of the same, rows 32, icons 14 to 16.
- **Layout.** The window's bar is 44 high, across the window; under it, the sidebar, 264 by default (`--sidebar-width`), resizable from 200 to 420, messages and composer in a centered 760 column (`--column-width`).
- **Icons.** Lucide only, through `ui/Icon`, tinted from tokens. No text glyphs as icons.
- **Selection.** As in a native app, chrome does not select: titles, labels, buttons, rows. What a user may want to copy
  does, as in a browser: messages, code, tool output, a field's help or error line and a card's note. A command a help
  line names (`hermes webapp`, the session token's `cat`) also has a copy button after it (an icon button, `sm`, its copy icon
  swapping to a check for 1.5 s, "Copied" in its tooltip).
- **Confirmations.** An action that cannot be undone (deleting a conversation, resetting an agent's tools, dropping an
  edit, disconnecting) asks first in the app's dialog (`ui/ConfirmDialog`), never the system's alert: a title that asks
  the question with what it acts on, a line on what is lost, then Cancel and the action named again, in `danger`.
  Escape, Cancel or a press outside keep everything as it was.
- **Loading.** Content that loads shows nothing for its first 400 ms, so a quick answer never flashes a placeholder,
  then its placeholder fades in, `base`: a skeleton where its shape is known (the sidebar's conversations, an agent's
  tool cards: muted bars in the rows' places, pulsing together, still under reduced motion), a spinner elsewhere (the
  app starting, a conversation's history, a personality, a model list). A button's own work (Connect, Create, Save)
  shows its spinner at once: it answers the press.
- **Load failed.** Content that did not load takes its placeholder's place with a muted line saying what did not load
  ("The conversations did not load.") and Try again, a small outline button (`ui/LoadFailed`): centered where the content
  would fill the space (a conversation, an agent's section), at the start in a list or a menu. It shows at once.

## Motion tokens

`ui/motion.ts`: `instant` 120ms (washes), `fast` 180ms (presses), `base` 240ms (moving into place), `slow` 360ms
(reveals). Presses scale to 0.97 (icon buttons 0.95) on `cubic-bezier(0.22, 1, 0.36, 1)`. Entering eases out,
leaving eases in and is faster. Reduced motion turns every line below into an instant change.

## Screens

### Connect

Task: point Talari at a gateway and get in. Object: the connection (URL and token, or a server reached over SSH).
Always available: Connect. States: empty form, invalid URL, connecting, refused token, unreachable host, SSH refused.
Over the form, Connect With, a segmented control: Address (at first) or SSH. Over SSH the form is one field, Server
(`you@server`, a host of `~/.ssh/config`, or `ssh://you@server:2222`), its help saying Talari runs ssh with the user's
keys and reads the Webapp's token on the server: Connect runs the system's ssh, never asking for anything (a key
ssh-agent or the Keychain does not hold is refused, and the line says to connect once in Terminal), reads where the
Webapp listens and its token there, and opens a tunnel to it from a local port; the server is kept as
`ssh://you@server`, its token never in the keychain. Each field's help line names the
command that gives it, with its copy button: `hermes webapp` under the address (filled with `http://127.0.0.1:9120`,
the Webapp's port, which an SSH tunnel keeps), the token's `cat` under the token. Above the form, when the session token `hermes webapp` writes is on this Mac
(`~/.hermes/webapp/session-token`) and no gateway kept has its address, On This Mac: a row, Hermes, its address
`http://127.0.0.1:9120`, and Connect (`primary`), which reads the token as it is then and connects, kept as This Mac;
when the Webapp does not answer, its row says to start it with `hermes webapp`. Under the form, once a gateway was saved
(the user disconnected from another, or the keychain lost the token), Saved Gateways: a row each, its name and address,
with Connect; a gateway whose token the keychain no longer has fills the address and asks for the token again.

| Change | Motion |
|---|---|
| Connect pressed | Press 0.97, `fast` |
| Connecting | Button keeps its size, spinner replaces the icon, label dims; a saved gateway's Connect and On This Mac's the same |
| Connect With picked | The segment's fill moves to it, `instant`; the fields under it swap at once |
| Error appears | Error line under its field, color only (no motion): it must read at once |
| Connected | The workspace replaces the page at once (sibling sections never slide) |

### Workspace (sidebar and conversation)

Task: talk to the agent and follow what it does. Object: a conversation. Always available: new conversation,
composer, stop while running. States: no conversations, loading list, loading the next page, archived section closed
or open (loading, failed), inbox absent, closed or open (some runs unread, one running, more than five), a scheduled run open while it runs, a conversation just archived (Undo offered), searching, no results,
empty conversation, history loading, streaming, tool running (with its progress), failed, opened, subagents at work or done, approval waiting (a command, or tasks to schedule, some kept), a connection card (waiting, installing, failed, settled), a notice from Hermes (info, warning, error, recovered), an agent's sign-in expired (or not checked, checking again), what a turn's review saved, a goal, loop or heartbeat (working, waiting, waiting on the user, paused, out of turns, done), a secret or sudo password asked, a message lost as the gateway restarted, question waiting (picked,
answered, skipped, closed elsewhere), a finished turn's work folded or open, model list loading or failed, a
model switch asking to be confirmed, no usage yet, attachments waiting, files dragged over, an attachment refused,
turn failed, an action on a
conversation failed, offline and reconnecting, one agent or several, filtered to an agent, a saved filter's agent gone.

The sidebar's rows read quiet: titles in the text's color at 85% (lighter than the full color, darker than the muted
labels and ages), all at the regular weight; the open conversation's
title takes the text's color, on the `sidebar-accent` fill (the foreground at 10%, so it reads on the material).
Its search field is the foreground at 5% under its hairline, not an opaque fill, so the ground shows through it too
(a touch darker than the sidebar in light, lighter in dark, as macOS's sidebar fields).

A gateway can hold several Hermes profiles, each its own agent (config, model, skills) with its own conversations; with several gateways kept, the sidebar lists all their agents and conversations as one, most recent first, a gateway's older rows waiting until the other gateways' pages before them have loaded, and an agent's name gains " · " and its gateway's name where two gateways' agents share it.
The interface calls them agents, the word a user thinks in; "profile" stays Hermes' own name, in the code and the
protocol. An agent reads by the name the Hermes app gave it (its title), else its display name (the
machine's, for an untitled default agent), else its id. With more than one, the sidebar lists every agent's conversations together, by activity, each row led by its
agent's avatar (its picture, else its initial on a disc in the agent's color: `profile-1` to `profile-6`, the one
picked for it, else given in the gateway's order), and the window follows the turns of all of them (activity dots, chimes, notifications, the
Dock's count). A filter heads the sidebar, under the window's bar: "All agents" (a layers icon on a neutral disc), a
gateway's name on that icon, or one agent's avatar and name, and a chevron. It opens a menu, "All agents" first, then the agents in each gateway's order, gateway after gateway
(with several gateways kept, each gateway's agents under its name, `xs` `muted-foreground`, as the composer's agent menu does;
here the name is a choice too, checked as the others, for all that gateway's agents),
each with its avatar, its name and its model (the provider's logo and the model's name, muted), the current choice
checked, and Agent Settings after a separator (it opens the Agent Settings window on the filter's agent); the Agent menu of the
menu bar lists the same choices, ⌃⌘0 for all and ⌃⌘1 to ⌃⌘9, with several gateways each one's agents after "All Agents on"
its name. Filtering narrows the list, its search and the Inbox to that agent or gateway; the open conversation stays. The
filter is kept for the next launch; an agent the gateway no longer has, or a gateway removed, falls back to all.
A new conversation (⌘N, the bar's plus) starts on the filter's agent; with no filter, on the agent of the
conversation opened last; else on the gateway's default one. Filtered to a gateway, on the agent of the conversation
opened last if it is one of that gateway's, else on its default one. Until its first message, the line under the composer starts
with an agent button (its avatar and name, no chevrons), which opens the same menu without "All agents", upward;
picking one moves the new conversation there and its model to that agent's default. Once the first message is sent,
the conversation's agent is fixed and the button goes; from then on the window's bar names it before the
conversation's title, as a path: its avatar (20), its name (muted), a chevron, then the title. The avatar and name
are a button (a wash under the pointer, the name in the text's color, the tooltip "Settings for" and its name) that opens Agent
Settings on that agent. The title truncates
first; the agent's name keeps its width up to 160. A new conversation's bar reads "New conversation"
alone, as the composer's button names its agent. The sidebar lists it as its first message is sent, before its
attachments are on the gateway, at the top of Today with that message as its preview; a first message that does not go
takes it back out. With one agent, no filter, no avatars, no agent button and no agent
in the bar show.

A conversation's commands (Rename, Pin or Unpin, Mark as Unread or Mark as Read, Archive or Unarchive, Delete) are in its row's context menu and, for the open
one, in the header's menu (the visible path, and the one keyboard users reach on macOS). Rename opens a small
dialog; Delete asks first in the app's confirmation dialog, Archive does not: archived conversations stay one click away in the
Archived section under the dated groups (closed by default, with their count), whose rows offer Unarchive. For 8
seconds after an archive, a notice at the foot of the sidebar names the conversation and offers Undo, which brings it
back, and reopens it when it was the open one and nothing else was opened since. The section stays as the user left
it, open or closed, across launches. A command the gateway refuses puts the row back and says why at the foot of the
sidebar ("Could not rename “…”: it is running a turn", or the gateway's own reason, "title … is already in use");
deleting a conversation already gone elsewhere is done. A pinned conversation, pinned here or in Hermes' own app (the
gateway keeps the pin, for every device), leaves its date group for a "Pinned" heading above the dated groups, under the
Inbox, most recently active first, however old it is; Unpin puts it back by date. Archiving a conversation unpins it,
as Hermes' app does, and an archived one offers no Pin. File offers Pin or Unpin Conversation for the open conversation, and the palette does too.

The header's menu also offers Export as Markdown (after Archive, before the separator), and File does too (⇧⌘E), once the open
conversation has its messages: the system's save dialog suggests its title as the file's name, and the file holds the
title, the agent's name and the date, then each message under You and each reply under the agent's name, its tools as a
list before its text (failed ones say so), questions and their answers quoted; reasoning, approvals and commands' output
are left out. A row's context menu does not offer it: its messages are not loaded. A file that could not be written says
so above the composer, as a message not sent does.

Hermes runs scheduled tasks (cron jobs) on its own and delivers each run as a conversation of its own, outside the
dated list. The sidebar's Inbox section, at the top of the list, holds them, newest first: it appears once any agent has
a run, and shows only on a gateway that keeps an inbox. Its header reads "Inbox" with how many runs are unread, on a
`primary` pill while any is (the muted count of runs otherwise), and opens or closes like the Archived section; it
starts open, and stays as the user left it. Open, it shows the five newest runs, then a "Show N more" row that lists
the rest. A run's row reads like a conversation's: the agent's avatar (with several agents), the task's name, the run's
first words muted under it, and its age at the end, or a spinner while it runs, or a `primary` dot while unread (its
title in the text's full color). Its context menu offers Mark as Read or Mark as Unread. Opening a run reads it. A run
still going opens read-only: its composer says so and sends nothing until it ends; a finished one takes a reply, and
becomes a conversation the user carries on (it stays in the Inbox). The filter narrows the Inbox to its agent or gateway, and the
search leaves it out.

A row's end shows its conversation's age, or what it is doing, for the conversations this window opened since it
connected: a spinner while a turn runs, a `warning` hand while the agent waits on an approval or a question, a
`success` check once a turn ended that the user has not seen, a `destructive` cross once one failed unseen. A turn
seen is one that ended while the window was in front on its conversation, or whose conversation the user opened
since, or read on another device after it ended; then the age comes back. Read state is Hermes' own, shared by every
device on the gateway: what the user sees here is marked read there (a conversation as it opens, and as they leave one
where a reply ended in front of them, not while a model switch there waits to be confirmed, which the mark would make
Hermes ask again), and a conversation the gateway holds unread (a reply since it was last read, or one marked
unread, here or elsewhere) shows the same `success` check, labeled "unread". One marked unread while open stays so
until the user leaves it. The list is read again as the window comes back to the front, so what another device did
shows then. Hovering a row (an active one included) swaps that end for an Archive button, the
row's Archive in one click. Turns ending in conversations the user is not looking at chime: a soft rising pair for
a reply, a double ping for an approval or a question, a low falling pair for a failure (Talari's own sounds, at 60%).
While Talari is not the active app the notification comes silent and the chime plays with it, so it sounds the same. The Dock shows how many conversations
wait on the user.

While a turn runs, each thought and tool call is its own row. A tool call is a card on `foreground/5`: its state (a
spinner, then a check in `success`, or a cross in `destructive` when the call failed), its name in monospace, what it
acted on (muted, one line) and how long it took. While it runs, a call whose MCP server reports its progress says
its last message where its detail goes, its percent where its length will go, and a thin bar fills under its line
(`primary` on `foreground/10`). A call with more to show has a chevron at its end and opens in place
on a press: why it failed (in `destructive`), the change it made to files as a diff (each file's path, then its lines,
added ones on `success/10`, removed ones on `destructive/10`, hunks muted), what it was given (its arguments) and what
it gave back, both monospace and selectable, the output cut at 80 lines with how many more there were. A failure is
read as Hermes reads it: a command's exit code other than 0, or a result that says it did not succeed. Calls read back
from history open the same way, with their arguments and output (their diff is not stored). A call Hermes runs
through its `tool_call` bridge shows as the tool it runs, with that tool's arguments. While the model is still writing
a call, before it runs, the call's card already stands at the end of the conversation, running, its detail "Writing
the call"; the call's own card takes its place as it starts. A running turn whose end shows nothing moving for 600 ms
(between a call and the next words of a model that sends no thoughts, or a conversation reopened while it thinks, as
no snapshot keeps its thoughts) ends with a spinner and "Working" in the Thinking label's monospace, the same band
sweeping across it; "Compacting" instead while Hermes compacts the conversation's context. When Hermes explains a
long wait on the model on its live status line (the provider silent for a minute, a local model loading or reading
the prompt, the network gone), the same row says it in its place ("Waiting on claude-sonnet-5-5: 60s waiting for the
first stream chunk"), at once and even after words already came, until the model answers again; the spinner's own
words Hermes sends on that line are not shown. A conversation reopened mid-reply shows the reply's words so far, and the next ones carry it on. A call that hands work
to subagents (`delegate_task`) says how far they are where its detail goes ("1 of 3 done", then "3 subagents") and
lists them under its line, one row each, open or closed: a state (a clock while waiting, a spinner, a check, a cross in
`destructive`, a muted cross when stopped), its goal (one line), how long it took or how many tools it used so far (muted,
monospace), and under them what it is doing (its last tool or thought, one line), else its reply (two lines; a
failure's in `destructive`), whole once the card is opened. A running one Hermes names (its events carry its id) has a
Stop button at the end of its goal's line (the square, ghost, small), a spinner while it stops; and, the card opened,
under its line, the end of its live transcript (its last 8 lines, monospace, muted, in a code block; "No output yet"
before it writes any), read every 2 s while the card stays open and it runs, then a field, "Message this subagent",
with a send arrow beside it, that hands it a message: a muted "It reads it after its current step." under it, or, refused, the text kept and
"It no longer takes messages." in `destructive`. A stop refused says why under the line, in `destructive`. Its output is not shown: the rows are its reply. Once it ends, a turn that called tools folds them, with
the words written between them, under one "Worked for 2m 45s" line above the answer, as the Hermes desktop does; the
answer, approvals, questions and errors stay in view. The time runs from the user's message to the turn's last row.
Once a turn ends, its answer has a Copy action under it (the reply's Markdown), always shown, as muted as metadata.

The composer is a card. On one line it is a pill (fully round): Attach (a plus on the `secondary` fill, round) at its
start, the field, then the microphone and Send, round, at its end. The field's placeholder names whom it talks
to, "Message Noa" ("while it works" during a turn), as the empty conversation asks "What should Noa do?": the
conversation's agent when the gateway has several or the Hermes app named it, else Hermes. While its gateway makes its
first attempt to connect (at launch, a server over SSH read first, or Retry), its agent not known yet, the empty
conversation shows the loading spinner ("Connecting") in that question's place. Under a Talari skin with an
emblem (Plume's is Talari's wing), the empty conversation shows it above that question, at the skin's size, drawn as
dots of `foreground` (the lighter its picture, the larger and brighter the dot), shimmering slowly. Under the
question's line, until a skin from a reply was applied or saved once, Ask Noa for a Skin (`sm`, `ghost`, a palette):
it writes "Make me a Talari skin: " in the composer and gives it the focus. While the agent lacks the Talari Skins
skill a line under it says "Installs the Talari Skins skill on Noa first.", and the press installs it (a spinner), then
writes; refused, the gateway's reason replaces that line in `destructive`. Hidden while Talari reads whether the agent
has the skill, or cannot. Over a picture or a video, the user's or a skin's (not a skin's shader), the question and its line sit in a bubble of `background`
at 85%, `radius-bubble`, as replies do in Bubble, so a busy ground stays behind them. Once the text wraps or holds a line break, or files
wait above it, it takes `radius-bubble` and the field spans the card over a row of the same buttons, Attach on the
left, the microphone and Send on the right, at once; it goes back to a pill once the text is shorter than when it
wrapped, without a line break, and nothing is attached. The field keeps its focus and caret through both. Under the card, outside it, a line of quiet controls
on the conversation's ground: on the left the agent button (until the first message) and the working directory; on
the right the model button (the provider's logo, the model's name and, for a model that reasons, its effort, muted,
after the name; no chevrons) and the usage.
Working directory: Hermes runs each conversation in a folder of the gateway's machine (the session's `cwd`, its
terminal's), on a git branch when it is a repository. The line names the folder by its last part, a folder icon
before it, then the branch after a chevron, all muted; pointing at it shows the whole path. It shows once the gateway
reports it: a stored conversation's own, a new one's its agent's default (`config.get` `project`), read again when
its agent changes unless a folder was picked. An agent whose terminal runs elsewhere gets its default unresolved
(`.`) until its conversation starts: the line reads "Default folder", its path "The agent's default folder", and
paths typed in the popup start empty and stay relative to it, the gateway resolving them. Pressed, a popup above it (the model popup's motion, w-96) holds a path
field, monospaced, starting on the folder with a trailing `/`, over the folders the gateway lists under it
(`complete.path`, files left out): first "Use" and the typed path (a check when it is the current folder), then
"Folders": `..` (corner-left-up) and each folder with a chevron. Choosing a folder goes into it, choosing Use moves
the conversation there (`session.mutate` `workspace`; a new one carries it to `session.create` as the user's pick) and closes the
popup; a refusal shows in destructive text under the list. During a turn the button is off, its tooltip saying the
folder changes once the agent is done (by its name, as everywhere the thread names whom the conversation talks to:
its agent, or Hermes for an untitled lone default).
Slash commands: a draft that starts with `/` and a name (one line, no attachment) is a command, not a message. While
it is written, a panel over the card (the popup surface, the card's width, up to eight rows then scrolling) lists the
gateway's completions (`complete.slash`): the name in monospace, its description muted, "Skill" after a skill; the
commands a window cannot run (`commands.catalog` says terminal, settings, messaging) are left out. Up and Down move the
highlight (the row's wash, the panel scrolling to keep it in view), Tab takes it, Return too unless the line already is it (then it runs), Escape closes the
panel until the line stops being a command. Talari runs `/new`, `/model` (the model popup opens), `/stop`, `/retry`,
`/branch` and `/title <title>` itself; the others go to the gateway (`slash.exec`, else `command.dispatch`) and show
in the conversation as a row: a terminal icon and the line, muted monospace, a spinner while it runs, then what it
printed in a code block (destructive text when it failed). `/background <task>` (`/bg`) and `/btw <question>` go to
side agents (`prompt.background`, `prompt.btw`) without touching the turn: their row spins until the answer arrives
(`background.complete`, `btw.complete`), which fills its code block; an answer to a row this window did not start
comes as a row of its own. A skill sends its message, the bubble reading the
command; a draft it gives back (`/undo`) returns to the composer. On a new conversation the command first creates its
session, as a first message would (the sidebar lists it once a message is sent, from the moment it goes). Models read by name, as the Hermes
app writes them ("Opus 5.5", "GPT-5.5", "Gemini 3.5 Pro"), a variant as a muted tag after it (Fast, Flash, Preview); a
search also finds the raw id. The button opens one popup: a row of provider tabs (each its logo, the current model's
provider selected), a search field, the tab's models with their context window, the current one checked on the same wash as the row under the pointer
(and highlighted on opening, scrolled into view), then the reasoning section. Typing searches every provider at once, in sections with their logos; clearing the field goes back
to the tab. The list keeps one height, so the tabs never move under the pointer. Logos keep their brand colors, and
the black ones take the foreground color so they read in dark; a provider without a logo (a custom endpoint) shows a
server. The reasoning section reads "Reasoning", muted, over the level's name (a muted flame after max and above,
the costly tiers), with a Thinking switch on the right unless the gateway says the model cannot stop thinking. Under
it, a slider of steps, as the system's: a thin rail of `foreground` at 15%, filled with `primary` up to a round thumb
of `background` ringed with `primary` (a small shadow under it), a dot under the rail for each level, the first and last under
the thumb's ends, "Faster" and "Deeper" at its ends. While thinking is off the fill and the ring turn `muted-foreground` and the
slider fades to 60%; picking a level turns thinking back on. The levels are the ones the model declares, else Hermes'
whole scale (minimal to ultra, persistent only when offered). A model that does not reason shows no section.
A pick applies to the conversation from its next turn (a running turn keeps its model); in a new conversation it waits
for the first message. When the gateway asks before a switch (a costly model, a smaller context), a dialog says why
and switches only on Switch; for a model picked before the first message, the dialog comes once it is sent and the
switch applies from the next turn. The usage shows how full the context is as a small ring (`primary`, `destructive` past 85%) and a percentage; it opens
the details: the context's meter and counts, tokens in, out and for reasoning, cache hits, calls and the cost when the
gateway knows it. As they open, what fills the context is read again (`session.context_breakdown`, Hermes' estimate):
the meter, taller there, splits its fill into those parts, one px apart, and lists them under its counts, one line each,
a dot of the part's shade, its name and about how many tokens (`~12.4k`, muted, monospace). The shades are the meter's
color (`primary`, `destructive` past 85%), whole for the conversation, the part that grows, and fainter for what each
turn sends with it (the system prompt, tools, rules, skills, MCP servers, subagents, memory). Until the parts are read,
or when the gateway does not say, the meter fills whole as before; read again, the last parts stay until the new ones come.
Hermes reports the context only once a model call of the agent's run counted it: a conversation opened again (after
the gateway restarted, or Hermes let it go) has none until its next reply, nor does one just compacted. Meanwhile the
breakdown is read as the conversation opens and its estimate stands in: the percentage reads `~14%`, the details
"Context ~14% full" with a muted `text-xs` line under the counts, "Estimated until the next reply counts it.", and the
next reply's figure replaces it at once. A model whose window Hermes does not know has no percentage: the button
reads "Usage", muted, and opens the rest.

Each conversation keeps its draft: what is written in the composer, and the files attached, stay with the
conversation when another one opens, and come back with it, until it is sent; a new conversation keeps one too. Drafts
last while the app runs.

A Talari skin Hermes writes in a reply (a code block of language `talari-skin`) shows as a card in its place, as wide
as the text: the skin's window in miniature (as Appearance's tiles draw it, its background moving), its name, its
author or line, how many of its colors are moved to stay legible, then Apply (adds it to the skins and picks it), Save
(adds it, the theme kept) and View JSON (the block as code under the card; Hide JSON puts it away). Its pictures are
https links or pictures on the agent's machine (what Hermes' image generation leaves there, read through the gateway,
the preview showing the skin's color until one is read); Apply and Save copy them, and its https videos, into the
skin's folder, so the skin outlives them (a link that does not download stays a link; a picture of the agent's that
cannot be read refuses the keep, saying so under the buttons). Once kept, Apply reads Applied while it is the theme,
Save reads Saved, both disabled. Talari never picks a skin without one of these presses. A block that is not a skin,
one that carries files (a reply's skin has colors, shaders, https links and the agent's pictures only), one with a
shader that does not compile (each of its shaders, its variants' too, is compiled as the card shows; the reason names
which, and its line and column), or one whose shader the GPU refuses shows a card with the reason and Ask for a Fix, which puts the reason in the composer for the
user to send. While the block is still being written, the card says Writing a Skin, its label shimmering.

A passage of a reply can be quoted: once text selected in a reply is let go, a small "Quote" button stands above it, and
the right-click menu offers Quote too (the whole reply when nothing is selected). The passage joins the draft as a
Markdown quote, after what is already written, the caret on the line under it.

The last turn can be taken back while no turn runs. Retry, beside Copy under the last answer, takes the turn back and
sends its message again. Edit, a pencil beside the last message while the pointer is over it, takes the turn back and
puts the message in the composer, to change and send again; Undo Last Message in the menu bar does the same. A message
that attached files offers neither Retry nor Edit (Hermes cannot take its files again): Undo still takes it back, its
text alone coming back. Older turns stay as they are.

Branch from here, beside Copy under any answer, copies the conversation up to that answer (its steps included) into a
new one, which the gateway titles after it ("Title #2"): it opens at once, its row on top of the sidebar, and the
original stays as it was. While a turn runs, its own answer cannot be branched from yet (the error says so); earlier
answers can.

Reactions. React, a smiling face with a plus beside Copy under any answer, and beside a message's bubble while the
pointer is over it (with Edit's pencil), opens a row of six emoji above it, Apple's Tapbacks (❤️ 👍 👎 😂 ‼️ ❓), the
one already left on the selection fill. A press leaves it on the message and closes the row; pressing the one already
left takes it off. Hermes keeps one reaction per author on a message, the user's and the agent's: a new one replaces
the user's own. A message's reactions show under it as small round chips, the emoji alone (under a bubble lined up
with its end, under a reply before its actions), on a faint wash, the user's own on the selection fill and edged
with a hairline (in Bubble, all on the bubbles' backing); pressing the
user's takes it off, the agent's only says whose it is ("Atlas reacted with ❤️"). A reaction shows at once and the
gateway's answer settles it; a refusal puts the old ones back and says why in the error line above the composer. A
message the gateway has not stored yet (one being sent, one waiting during a turn, a reply still being written) offers
no React. With Reactions on in Agent Settings, General, the agent reads the reactions left since its last turn with
the next message, and can react itself (Hermes' react_to_message tool): its reaction comes on the message as it
reacts. Reactions left before stay shown with the switch off.

Voice. Read Aloud, a speaker beside Copy under any answer, has the agent read it with its own voice (Hermes' text to
speech, `/api/audio/speak`, as set up on the agent: Edge's free voices unless another is configured, the Edge one picked in Agent Settings, General): its code blocks
are left out, and it is read in pieces of whole paragraphs or sentences, about 600 characters each, the next asked for
while one plays, so the reading starts after the first piece. While the first is being made the speaker is a spinner;
while it plays, a square, Stop Reading. One reply reads at a time: another's Read Aloud stops the first. Opening
another conversation stops it too. With Read Replies Aloud on (Settings, Voice), each reply of the open conversation is
read the same way as its turn ends, its speaker turning into the spinner, then the square, as if pressed; a reply that
ends in another conversation is not read. A voice the agent does not have, or one that fails, shows in the error line above
the composer, until the draft changes. Dictate, a microphone before Send (only where the system can
recognize speech, and on macOS in a packaged app: `nsh run`'s host has no Info.plist to ask with), writes what the user says into the draft as they speak, with the system's own recognition (macOS
asks once for the microphone and for speech recognition), in the language picked in Settings, Voice (the Mac's
language until one is): after what is already written, on its line after a space.
While it listens, the microphone sits on the selection fill and reads Stop Dictation; pressing it again stops and keeps
what was heard. Typing meanwhile stops it, the typed text kept; sending, or opening another conversation, stops it.
Dictate is also in the Conversation menu (⇧⌘D, Stop Dictation while it listens). A microphone the user did not allow,
or a recognizer that fails, shows in the error line, the System Settings pane to visit named; silence says nothing.

Attachments. Attach, a plus at the start of the composer, opens the system's file picker (several files at
once); files dropped anywhere on the conversation, and images or files pasted in the composer, attach the same way.
They wait in the composer's frame, above the field, in one row that scrolls sideways: an image as a 56pt rounded
thumbnail, any other file as a chip (a file icon, its name, its size, muted), each with a remove button in its corner.
Send needs text or an attachment. Images reach the model as images; other files are staged in the conversation's
workspace on the gateway, which the agent reads with its tools. A photo the gateway takes only as a file (HEIC, as
iPhones take them, HEIF, AVIF, TIFF), or a JPEG over 1.5 MB (a camera's), is drawn again as a JPEG as it is
attached, upright, its longer side at most 2048 px, and waits as an image named `.jpg` (a JPEG drawn again only when
that makes it lighter); one the system cannot read stays a file. A file over 16 MB (what the gateway takes in one upload), or one that cannot be read, is not
attached, nor an image past the ten a message carries (Hermes refuses more): the error line above the composer says
which. While files are dragged over the conversation, a drop zone
covers it (a dashed border, "Drop to attach"). The sent message shows its images as thumbnails and its files as
chips above the bubble, right-aligned with it; a reopened conversation shows the same, its images read back from the
gateway (a muted tile with an image icon until they arrive, and if they do not). An attachment goes to the gateway as
soon as it is attached, one after the other in the row's order, while the message is still being written: until it
is there its thumbnail or chip is dimmed to 60%, the one on its way with a small spinner (at a thumbnail's center, in
place of a chip's file icon), and it comes back to full once there. A gateway without the upload routes takes files on
its socket, 6 MB at most (what one message carries): a larger one is refused as the message is sent, by name. One that could not go then goes with the message, as does one attached to a new conversation whose agent
changes before it is sent, or one kept more than 12 hours in a draft. While its attachments go to the
gateway, one after the other, before the message itself, a line under the dimmed bubble counts them, the one on its way
included: "Sending 3 of 20 attachments" ("Sending the attachment" for one), muted `text-xs` as the steer's caption; it
goes once the last one is there. Images already up when it is sent count at once. Left meanwhile and opened again, the conversation shows that bubble and its count as
they are, at once: a new one is not on the gateway until its message is.

While a turn runs, the composer stays open: a message sent then reaches Hermes in the turn (the gateway's steer),
without stopping it. It shows at the end of the flow, dimmed, under "Noa reads it after this step" (the agent's name), while the turn
goes on above it; once Hermes has read it (its current tools finished, or its reply finished and it answers the message next)
it takes its place and the turn continues under it. Stopping the turn first drops it, and its text comes back in the
composer. A turn that ended as it was sent takes it as an ordinary message, once Hermes says nothing took it; a running
agent that turned it down may have read it, so it comes back in the composer and the error line says so ("Noa may have
read this message already: send it again once this turn ends if not."), rather than going twice. A Stop the gateway
refuses says why in the error line ("Noa did not stop: …"). The send button shows beside Stop while there is something
to send.

Option-Return, while a turn runs, queues the message instead: Hermes keeps it and runs it as its own turn once the
running one ends, the next ones after it in the order sent (the gateway's queue; Return keeps steering, and the
placeholder says "Message Noa while it works, ⌥↩ to queue"). A queued message stays out of the conversation until its turn starts, where it comes in as
any message does. Until then it waits in a card above the composer, under the plan's place, on the same glass: a
`clock` icon, "Queued" and how many, then one line per message, oldest first, its text on one line (its attachments
counted after it). The messages other windows or the terminal queued on the conversation show there too, as Hermes
lists them. Over a line (or with the focus in it), its actions fade in at its end, each where Hermes serves it: Send
in This Turn (`corner-left-up`, the running turn reads it after its current step, the line then reading "Sending in
this turn", muted, without actions, until its turn takes it, or back in its place if the turn never read it), Stop
and Send Now (`play`, the running turn stops and this message runs next, ahead of the others), Edit (`pencil`, out of
the queue and into the composer, after what is written there) and Remove (`x`). Hermes cannot reorder its queue:
Stop and Send Now is the one way to jump it. A queue a Stop held elsewhere says "Held after a Stop" in the header,
with Resume. An action the gateway refuses puts the line back and says why in the error line. The card goes with
the last message.

After a turn, Hermes may suggest what to say next (the gateway's prompt suggestion): the empty composer shows it in
place of its placeholder, in muted text, with a "Tab" key cap before the microphone. Tab or the right arrow puts it in the
field, to send as it is or to edit; Escape hides it until the next turn. Typing, a turn starting or another
conversation hides it too. It is never sent for the user.

Up in the empty composer brings back the last message sent, and each press an older one: first the open
conversation's, newest first, then the other messages sent to its agent, from Talari or Hermes' own CLI and TUI (the
profile's prompt history, `prompt.history.list`, read as a conversation opens and kept a minute), each once. Down walks
back to the newer ones, then to what was written before the first Up. A message brought back fills the field, the caret
at its end, to send as it is or to edit; once edited, Up and Down move the caret again, and so do they in a draft the
user wrote, or while the slash completions are open. Each message sent joins the agent's history (`prompt.history.add`).

The window's bar runs across the whole window, over the sidebar and the conversation, the same glass as the composer.
At its start, after the window's buttons, Hide or Show Sidebar and New Conversation keep their place whether the
sidebar shows or not; the conversation's title starts where the conversation does (by the sidebar's edge, or after
those buttons when it is hidden), and its menu and the connection's state end the bar. A hairline runs under the
bar across the window, always; the sidebar starts under it, its content 12 below it, its edge a hairline
too. The conversation goes on under the bar, so scrolled, its messages pass under it, blurred.

The composer sits over the end of the conversation, which scrolls down to it: the last message rests just above it.
The composer and the plan are glass (Liquid Glass from macOS 26, a blur before it, with `background` at 40% over it in light, 70% in dark, where the glass
alone reads lighter than the conversation),
so scrolled up the messages pass under them, blurred, and fade out at the window's bottom edge, masked rather than painted over so a picture or a skin's ground shows through (gone
under the line under the composer, its 48pt from the window's bottom edge, so the agent, folder and model stay clear,
fading from 32pt inside the composer to 16pt above it, where the last message rests, so text softens before
the composer's edge and a message at rest stays whole). Scrolled up, a round jump button shows centered above the composer (or the plan), to say there is more
below; a dot on the button says Hermes has written since.

When Hermes plans its work (the todo tool), the plan shows above the composer while the turn runs: a card with
"Tasks" and how many are done ("2 of 5", cancelled ones not counted), then the tasks in order, a subtask indented
under its parent. A task to do has an empty circle, muted; the one in progress a dotted circle and the foreground
text; a finished one a check in `success` and muted text; a cancelled one a cross, muted and struck through. The
header folds the card to one line that names the task in progress; folded or open, it stays so for the conversation.
A plan whose tasks are all done stays 4 s for its last check, then goes; a turn that ends before its plan is done
takes the plan with it. Reopening a conversation shows its plan only if its turn is still running.

When the agent asks a question (the clarify tool), a card in the flow shows it with its choices as lettered rows
(the agent's recommended one first, "(Recommended)" in muted text), a field for another answer, and Skip. A
single-choice question is answered by its row; a multiple-choice one by Send, once rows are picked. The gateway
asks one question at a time. Answered, the card keeps the question with the answer under it, as it reads in a
reopened conversation.

An approval for scheduled tasks ("Atlas asks to schedule 2 tasks") lists them as numbered checkbox rows, each its
name and, muted, when it runs; all are kept until unchecked, and Allow is disabled once none is. An answer the gateway
refuses says so under the conversation ("The answer was not sent: ...") and leaves the card to answer again.

An approval or a question still open when its turn ends, or an approval Hermes drops (the turn stopped, the session
closed), is closed: an approval's title reads "No answer" and its buttons go, a question's line reads "No answer".

When the agent asks to install or connect something (Hermes' manage_connections: MCP servers, app accounts, plugins,
skills), a card in the flow under its call says so ("Atlas asks to install an MCP server", or "asks to change its
connections" for several kinds), then one row per target, under a line: its icon by kind, its name, what it runs or
reaches boxed in monospace, its instructions and what the last step said (in `destructive` once it failed). A row
waiting shows the credentials it asks for as fields (masked when secret, its prompt under it, the value sent with the
approval only and never kept), then its action ("Install", "Connect", "Enable"...), disabled until a required field is
filled, and Skip. A row at work shows a spinner and "Working" at its end, or "Waiting for the sign-in" with Open
sign-in page when it waits on a browser; a failed or expired one offers Try again and Skip. Once no row waits on its
first answer, Continue lets the agent go on without the rest. The turn waits until every row is done, Continue, or
Hermes' deadline (ten minutes). Settled, the rows keep how they ended ("Installed, 26 tools", "Skipped", "Not done"),
the buttons go, and a muted line says why when not every row was done ("Went on without the rest", "No answer in
time", "Stopped"). An answer the gateway refuses says so on the card. Resuming a conversation whose card is open
shows it again; a settled one is not kept in history, where its call's card holds what it answered.

Hermes' notices (a memory provider it could not reach, credits running low, a recovery) show above the composer, over
the cards there, for the conversation whose session sent them: a bordered row on the card fill, its level's icon
(`info` muted, a warning in `warning`, an error in `destructive`, good news in `success`), the notice, its detail
muted under it, and a × that closes it. A notice of the same key replaces it; Hermes withdraws it, or it goes after
its time when it has one.

When a provider the agent signs in to over OAuth (Codex, Claude, Nous Portal) says its sign-in expired, a card shows
above the composer of that agent's conversations, under the notices, as the other asks do: "ChatGPT or Codex
Subscription sign-in expired" (or "Could not check the ... sign-in" when Hermes could not reach it), Hermes' words
muted under it, then "On the gateway's machine, run:" and the command that signs in again in a code block, with a
copy button beside it, and Check Again (outline, small, a spinner while Hermes checks). The × at its top closes it
until the sign-in changes. It goes by itself once Hermes sees the sign-in back; a check that fails says why in
`destructive` beside the button.

After a turn, Hermes' background review may save something: a quiet line under the turn (after a message sent since,
when there is one) says what in Hermes' words, without its emoji ("Self-improvement review: User profile updated"),
muted and small beside a `brain` icon, with View memory (View skills, when it speaks of a skill), which opens Agent
Settings on that section of the conversation's agent. Live only: history keeps no such line.

The conversation's goal (`/goal`), loop (`/loop`) and heartbeat (`/heartbeat`) show in one card above the composer,
over the plan, a row each: its icon (`target`, `repeat`, `heart-pulse`) in the tone of where it stands (a goal at work
in `success`, waiting or paused in `warning`, judged unachievable in `destructive`, done muted; a loop or heartbeat
muted, `warning` when paused), its text (two lines at most), a muted line under it ("Waiting until 2:10 PM: The build
takes ten minutes.", "Waiting on you: ...", "Paused by you", "Out of turns: Resume gives it 20 more", "Every 5 min ·
Next at 2:05 PM", "Every 30 min · Sent 3 times"), a goal's subgoals under that with an empty circle each, then at the
row's end a goal's turns ("1 of 20 turns", tabular, muted) and its actions, small ghost icon buttons named by
tooltip: Stop Waiting (`fast-forward`), Pause (`pause`) or Resume (`play`), and Clear or Stop (`x`). An action's button
shows a spinner while it goes, the others disabled; a refusal shows in `destructive` under the rows. A goal resumed
sends its prompt, as `/goal` does. The card goes once none is left.

When the agent needs a secret only the user holds, a card shows above the composer (over the plan): a sudo password
("Atlas needs your sudo password", the command boxed in monospace, the agent keeping it for the conversation's next
sudo commands), or a skill's setting ("Atlas needs GITHUB_TOKEN", its prompt muted, saved in the agent's settings
and never shown to the model). The field is masked; Send answers, Skip lets the command go without it. The card goes
once answered, and when Hermes stops waiting (two minutes) or another window answers.

A message whose turn the gateway lost as it restarted holds every later one back until the user decides. A card
above the composer (with the asks) says so: a `circle-alert` icon, "A message was lost as the gateway restarted",
the message muted under it (three lines at most), then Retry (primary: sends it again) and Discard (outline: lets it
go). Either one lets the messages behind it go on; the card goes once Hermes no longer lists the turn.

A conversation whose events stopped (the connection came back, or the gateway dropped a backlog it could not send)
is followed again without its history: the open one is read again; one running elsewhere loses its spinner and
shows the check once its turn ended meanwhile.

| Change | Motion |
|---|---|
| Hover and press on buttons and rows | Wash `instant`; buttons press 0.97, `fast`; rows wash only |
| Current conversation changes | The new row's fill sweeps in from the side of the previous row (above or below), clipped to the row, `base` ease-out, as the previous row's fades out `instant`: it reads as the selection moving there without covering the rows between. From more than 4 rows away, or with no previous row, it fades in `instant`; the titles' colors change at once |
| Sidebar collapses or opens | It slides out to the left under the bar (its content keeps its width, clipped by the window's edge) as the conversation widens into its place, and back in the same way, on a spring with no bounce that settles in `slow` (most of the way in the first third). The bar's title glides with the sidebar's edge, on the same spring, to rest after the bar's buttons; the buttons stay where they are. With reduced motion it goes or comes at once |
| Agent menu opens | Menu motion (grows from 0.97, fades in, slides 4pt from the filter downward, or from the composer's agent button upward), `fast`; leaves fading, `instant` |
| Filter picked | The filter's avatar and name change at once; the list loads as below, then the agent's or gateway's rows appear at once. The open conversation stays as it is |
| Agent picked in the composer | The button's avatar and name change at once, and the model button's label with them, `instant` |
| First message sent | The agent button goes at once, the model button taking its place, as the message appears |
| Another agent's turn runs | Its row's activity dot, as for any conversation the window follows; the row moves to the top of its group as a list update |
| Sidebar edge hovered or dragged | The resize cursor; a 2pt `foreground/15` line covers the edge's hairline, `instant`. The sidebar follows the pointer frame by frame, between 200 and 420. Its width and whether it shows are kept for the next launch |
| Conversation list scrolled | Its rows fade out over 12pt at the top edge, under the search field, and at the bottom one, above Settings, wherever more rows lie past that edge (the platform's fading edges) |
| Conversation list loads | After 400 ms, a skeleton fades in, `base`: a date group's label and eight rows (an avatar's disc with several agents, a title's bar of varying length), pulsing; the rows replace it at once (no wave: the list is chrome). A gateway not listed yet loads from its first attempt to connect; while none it lists is connected and nothing is listed, the list says "Not connected: the conversations show once the gateway answers." instead of "No conversations yet." |
| Next page loads | Scrolling near the end shows a spinner row under the last one; the rows append at once |
| Inbox section opens or closes | As the Archived section; "Show N more" lists the rest of the runs below the five with the same `LayoutAnimation` and goes |
| A scheduled run lands or ends | Its row comes in at the top of the Inbox, or its spinner gives way to the unread dot, as a row's state changes; the header's count changes in place, and its pill fades in, `base` |
| Run read | Its dot shrinks out as a row's state changes and the age grows in; the title eases to the row's 85%, `fast`; the pill's count changes in place, the pill fading out with the last unread run |
| Scheduled run open while it runs | The composer's placeholder says the run is still going and its send button stays disabled; when the run ends they come back at once |
| Archived section opens or closes | Its chevron turns 90°, `fast`; its rows come in or leave with `LayoutAnimation`, `base`. The first opening shows a spinner row under the header, then the rows at once |
| Conversation unarchived | Its row leaves the Archived section and takes its place among the dated groups: `LayoutAnimation`, `base` |
| Conversation pinned or unpinned | Its row leaves its place for the Pinned group, or back to its date group, the rows between closing and opening the gap: `LayoutAnimation`, `base`; the Pinned heading comes and goes with its first and last row |
| Search typed | The list becomes the results at once (flat, no date groups); a spinner replaces the field's search icon while the gateway searches, then the ranked results replace the local ones at once |
| Search cleared | The clear button fades out `fast`; the grouped list comes back at once |
| Context menu or header menu opens | Grows from 0.97 and fades in, sliding 4pt from its anchor, `fast` ease-out; leaves fading, `instant`, on a choice, Escape or a click outside (a right click on another row moves the context menu there) |
| Menu item hover | Wash `instant` (destructive item: a `destructive/10` wash) |
| Rename dialog | Scrim fades and the panel rises 8pt from 0.97, `base` ease-out; leaves fading, `fast` |
| Delete asked | The confirmation dialog, with the rename dialog's motion |
| Agent deleted (in Agent Settings) | Its conversations leave the list at once; the open one, if its, gives way to a new conversation at once |
| Conversation archived or deleted | Its row leaves and the rows below close the gap: `LayoutAnimation`, `base`; an archived one joins the Archived section (its count changes in place) |
| Undo notice | Comes in above the sidebar's foot, fading `base` (`LayoutAnimation`, opacity); leaves fading the same way after 8 s, on Undo, or replaced by the next archive's notice |
| Archive undone | The notice leaves; the row takes its place among the dated groups as an unarchived one does |
| Conversation renamed | The title changes in place (the user typed it: nothing to explain) |
| New conversation's first message sent | Its row joins the top of Today at once, as the rows below move down: `LayoutAnimation`, `base`; a message that does not go takes it out the same way |
| A row's state changes | Its end swaps age and icons in place: the new one grows in from 0.6 as the old shrinks and fades, `base` ease-out (the icon swap). At once under reduced motion; the spinner rests as a still ring |
| Row hovered | The row takes the hover wash, `instant`, and its title the text's color at once; the end's age or icon fades out and the Archive button fades in over it, `fast`; back when the pointer leaves |
| Action failed | The row comes back with the same `LayoutAnimation`; an error line appears above the list, color only |
| A conversation opens | Messages replace the previous ones at once, scrolled to the end; the composer shows that conversation's draft at once, the caret at its end. A history that takes more than 400 ms shows a spinner meanwhile, fading in, `base` |
| User message sent | Rises 8pt and fades in at the end of the list, `slow` ease-out, as if from the composer; the list follows to the bottom. Only messages sent from this window; reopened ones show at once |
| Reply streaming | Text grows in place; a pulsing caret dot under it while the turn runs |
| Turn ends | The answer's actions fade in under it and rise 4pt, `base` ease-out, after the fold; in a reopened conversation they show at once |
| Text selected in a reply | When the drag ends, a "Quote" button fades in above the selection, `fast`; it goes at once on a press elsewhere, Escape, a scroll or another conversation opening |
| Passage quoted | The quote is in the composer at once, the caret under it and the field focused; the button goes at once |
| Pointer over the last message | A pencil fades in beside the bubble, `fast`, and out when the pointer leaves |
| Turn taken back (Edit, Undo) | Its message and replies leave and the list closes up: `LayoutAnimation`, `base`; the message's text is in the composer at once, the caret at its end |
| Retry | The answer and its steps leave the same way; the message comes back as a sent one does and the new answer streams under it |
| A skin's block being written | Its card shows Writing a Skin, the same band sweeping across the label as Thinking's |
| A skin's block ends | The card takes the skin's window, name and buttons at once; its background starts moving |
| Apply or Save pressed | The button shows its spinner while the skin's pictures are copied (at once without any), then becomes Applied or Saved, disabled; Apply: every window takes the skin's colors at the next frame |
| Ask for a Skin pressed | A spinner replaces its palette while the skill installs; then the composer's text and focus at once; once a reply's skin is applied or saved the button and its line leave at once |
| View JSON pressed | The code opens under the card: `LayoutAnimation`, `base`; closed the same way |
| Ask for a Fix pressed | The reason is in the composer at once, the caret at its end and the field focused |
| React opened | Menu motion, from the button (grows from 0.97, fades in, slides 4pt), `fast`; leaves fading, `instant` |
| Reaction left or taken off | Its chip comes or goes at once under the message, the rows under it moving with `LayoutAnimation`, `base`; the agent's comes the same way as it reacts |
| Reply copied | Copy's glyph becomes a check, `fast` (shrinks out, grows in from 0.6), and back after 1.5 s |
| Read Aloud pressed | The speaker turns to a spinner at once while the first piece is made, then to the square, `fast` (shrinks out, grows in from 0.6), as the reading starts, and back to the speaker when it ends or stops |
| Dictation started or stopped | The microphone takes or leaves the selection fill at once; the draft grows as words are heard, at once |
| Branched from an answer | The new conversation opens as a picked one does, its row coming in on top of the sidebar and taking the selection; the button keeps its place, disabled, until it opens |
| Reasoning streaming | A brighter band sweeps across the muted "Thinking" label, left to right, natively, every 1.8 s, while it grows; collapsed by default. Still under reduced motion |
| Tool call running then done | Spinner icon, then a check or a cross, color `instant`; while it runs its name is muted and the same band sweeps across it, then it takes the foreground color, `instant` |
| Tool call being written | Its card stands at the end of the conversation as a running one, at once; the call's own card replaces it, `instant`, as it starts, and it leaves at once when anything else comes |
| A running turn shows nothing moving | After 600 ms, "Working" ("Compacting" while Hermes compacts the context) comes at the end at once, its band sweeping as Thinking's (still under reduced motion); it leaves at once as anything of the turn comes |
| Hermes explains a wait on the model | The row comes at once with the wait in place of "Working", its text changing in place as Hermes rewrites it; it leaves at once as the model answers |
| Tool call progresses | Its bar's fill widens, 240 ms ease-out; at once under reduced motion. The bar leaves with the spinner, `instant` |
| Subagent moves on | Its state icon and its lines change in place, `instant`, a message it ended before reading on a line of its own under them; a row's reply grows to its whole length as the card opens |
| Subagent stopped or messaged | Stop turns to a spinner at once, and leaves with the row's spinner as it ends; a message sent leaves the field at once, its note under it, `instant`; its transcript's lines change in place, `instant` |
| Tool call opened or closed | Its chevron turns 90°, `fast`; what it holds unfolds, its height springing from zero and back, the rows under it moving with it; at once under reduced motion |
| Turn ends (it called tools) | Its steps fold under the "Worked for" line: `LayoutAnimation`, `base`; the answer stays where it is |
| "Worked for" line opened or closed | Its chevron turns 90°, `fast`; the steps come in or leave with `LayoutAnimation`, `base` |
| Approval requested | The card appears in the flow; its buttons press as buttons do |
| Scheduled task unchecked or checked | Its number badge empties or fills, `instant`; Allow disables once none is kept |
| Connection card asked or moved | The card appears in the flow at once, like an approval; a row's end, fields and buttons change in place, `instant`, as Hermes reports each step |
| Hermes notice shown, replaced or withdrawn | Above the composer at once; replaced in place, and gone at once when closed, withdrawn or out of time |
| Review line after a turn | Comes in under the turn at once |
| Sign-in expired or back | Its card shows above the composer at once, and goes at once once back or closed |
| Goal, loop or heartbeat changed | The card appears above the composer at once; a row's icon tone, line and buttons change in place, `instant`, as Hermes reports each change; gone at once when none is left |
| Secret or sudo password asked | Its card shows above the composer at once, and goes at once once answered, skipped or withdrawn |
| Message lost as the gateway restarted | Its card shows above the composer at once, and goes at once once retried, discarded or no longer listed |
| Question asked | The card appears in the flow, at once like an approval; the list follows to the bottom |
| Choice row hover and pick | Wash `instant`; a picked row's letter badge fills with `primary`, `instant` (a multiple-choice row toggles) |
| Answer sent | The choices, field and buttons leave and the answer line takes their place: `LayoutAnimation`, `base` |
| Question closed elsewhere | Same `LayoutAnimation`; the line reads "No answer", muted |
| Approval or question left open as its turn ends, or an approval dropped | Closed at once: an approval's title reads "No answer" and its buttons go; a question as when closed elsewhere |
| Slash command panel shows or goes | At once, over the composer |
| Draft wraps past one line, or comes back to one | The pill becomes the stacked card (field over its buttons) at once, and back at once; the caret stays |
| Working folder popup opens | As the model popup |
| Model popup opens | Menu motion (grows from 0.97, fades in, slides 4pt from the composer upward), `fast`; leaves fading, `instant` |
| Pointer over a model | The row takes the hover wash, `instant`; the current model keeps it, so two rows show it while the pointer is elsewhere |
| Provider tab changes | The underline slides to the tab with the native spring (at once under reduced motion); the list becomes the tab's models at once |
| Search typed in the model popup | The list becomes every provider's matches at once; clearing it brings the tab's list back at once |
| Level picked | The thumb and the fill move to it at once, as the system's slider does; a drag moves level by level; the pointer is a hand over the rail and a grab hand on the thumb; the level's name changes in place |
| Thinking switched | The switch's thumb slides and its track fills, `fast` ease-out; the slider's fill turns gray and it fades to 60%, or comes back, `fast` |
| Model or effort picked | The button's label changes in place, `instant`; it comes back as it was if the gateway refuses |
| Switch confirmation | The dialog's motion |
| Usage changes | The meter's fill and the percentage change in place, width `base` ease-out; no motion under reduced motion |
| Usage details open | Menu motion, from the usage pill |
| Context parts read | The meter's single fill is replaced by its parts and their lines come under it, at once; read again, they change in place |
| Attachment added | Its tile fades in and grows from 0.9 at the end of the row, `base` ease-out; the frame grows with `LayoutAnimation`, `base`, for the first one |
| Attachment removed | Its tile leaves fading, `fast`, and the others close the gap: `LayoutAnimation`, `base` |
| Attachment going up as attached | Its thumbnail or chip dims to 60% at once; the one on its way shows a spinner: an image's `xs`, muted, at its center, on a small round of the background at 80% so it reads over any photo; a file's `md`, muted, in its icon's place; it rests under reduced motion; once there it comes back to full, `fast` |
| Files dragged over the conversation | The drop zone fades in, `fast`, and out when they leave or drop |
| Attachment refused | The error line appears above the composer, color only, as a failed send's |
| History image loading | A muted tile with an image icon, then the image fades in, `base` |
| Send and stop swap | One button: the arrow shrinks to 0.6 and fades as the square grows in from 0.6, `base` ease-out, and back; its fill changes color `fast` |
| Typing while a turn runs | The send button grows in from 0.6 and fades in beside Stop, `base` ease-out; it goes at once once the field is empty or the turn ends |
| Message sent during a turn | Rises in at the end as a sent message does, dimmed with its caption; the reply goes on above it |
| Attachments on their way | The count under the dimmed message changes in place as each arrives; the line leaves with no motion once the last is there |
| Message queued (Option-Return) | The field empties at once; the queue card comes in above the composer with `LayoutAnimation`, `base`, or its new line does |
| Pointer over a queued message | Its actions fade in at its end, `fast`, and out when the pointer leaves |
| Queued message removed, edited, sent or started | Its line leaves and the others close up: `LayoutAnimation`, `base`; the card leaves the same way with its last line |
| Message read by Hermes | The caption goes and the bubble takes full opacity, `base`; the turn's next steps come under it |
| Message dropped by Stop | It leaves at once and its text is back in the composer |
| Suggestion offered | The placeholder becomes the suggestion at once (a native placeholder); the "Tab" key cap fades in, `fast` |
| Message brought back (Up, Down) | The field's text is replaced at once, the caret at its end; the card grows or shrinks to it as when typing |
| Suggestion taken or hidden | Taken, its text is the field's at once, the caret at its end; the key cap fades out, `fast` |
| Plan appears | The card fades in and grows up out of the composer: `LayoutAnimation`, `base`; a conversation at its end keeps its newest lines in view above the card |
| Task progresses | Its icon swaps in place (the new one grows in from 0.6 as the old shrinks and fades, `base` ease-out); its text changes color `fast`; the count changes in place |
| Tasks added or removed | They come in or leave and the others move: `LayoutAnimation`, `base` |
| Plan folded or opened | The chevron turns 90°, `fast`; the rows leave or come in, the card's height following: `LayoutAnimation`, `base` |
| Plan done, or the turn ends | The card fades out and the conversation takes its place back: `LayoutAnimation`, `base` (after 4 s for a finished plan) |
| Scrolled up | The jump button fades in and grows from 0.6 above the composer, `base` ease-out. Back at the end, it goes the same way |
| Written while scrolled up | The jump button's dot fades in, `fast`; it goes with the button |
| Conversation's agent fixed (first message sent, or a conversation opened) | Its avatar and name show before the title in the bar at once |
| Pointer over the bar's agent | Its wash fades in and its name darkens, `fast`; pressed, it scales to 0.97 |
| Connection lost | Status dot in the header turns muted, label "Reconnecting", color `instant` |
| Command palette opens | The panel falls 8pt into place from 0.98 as it fades in, `fast`; it goes fading |
| Palette's highlight moved by the keys | The list scrolls at once, only as far as keeps the next entry in the way it moves in view: past the last, the list's padding under it; up onto a section's first, its heading. The highlight following the pointer scrolls nothing. The footer's action changes at once |
| Palette's query typed | Its rows change at once, the first one highlighted; the gateways' search adds its conversations a moment later, a spinner at the field's end meanwhile |
| Reduced motion | All of the above instant; spinners and pulses rest |

### Command palette

⌘K (View, Command Palette, and Shortcuts can change it) opens a palette over the top of the main window, 560 wide,
80 from the top, with no scrim (a press beside it closes it): a panel of the chrome's glass, as the sidebar and the
window's bar (what is behind it blurred, under the chrome's wash of `background`), `rounded-lg`, a hairline and a
shadow. A search field
first ("Search conversations and commands", `text-base`, a search icon before it, then a spinner while the gateways
search and an `esc` key), a hairline under it, then its entries in sections, 384 tall at most, scrolling, and a
footer 36 tall under a hairline: the Up and Down keys, "Navigate", then the Return key and what it does to the entry
highlighted (Open Conversation, Run Command, Start Conversation, Filter Sidebar, Apply Theme, Open Settings, Open
Agent Settings). A key is a cap 20 tall on `foreground/5`, `rounded-sm`, its name `xs` `muted-foreground` or its icon
`xs` muted; a shortcut shows as one at an entry's end too. A section's heading is `xs`
`muted-foreground`; an entry is 36 tall: an agent's avatar or a muted icon, its label, a muted detail after it
(who it is for, or what the search matched), then its shortcut at its end, or a `primary` check for the one in
effect. The highlighted entry lies on `foreground/5`. Up and Down move around the ends, keeping the entry after it, in
the way they go, in view, the list's padding under the last and a section's heading over its first; Return runs it, a
press too; Escape clears the query, then closes it.

Empty, it offers the sidebar's six latest conversations (Recent Conversations, not the open one) and the menu bar's
commands that can run now (Show or Hide Sidebar as the menu says it). Typed, the entries holding every word come
by section, each one's best first (the label starting with the query, then a word of it) and six at most:
Conversations (the listed ones whose title or preview holds it, then what every agent's search on the gateways
finds, with its snippet; eight at most), Commands, Agents (with several agents: New Conversation with one of them),
Sidebar (with several: Show All Agents, each gateway's, or one agent, the filter checked), Themes (Talari, Hermes
Skin, each Talari skin, the one worn checked), Settings (its pages) and Agent Settings (each agent's sections, the
agent after it). Nothing found says "Nothing matches." An entry chosen closes the palette and runs.

### Panel (beside the conversation)

Task: look at what the open conversation works on, on the gateway's machine, without leaving it. Object: the
conversation's folder, what its git repository changed, and what its agent runs in the background. States: hidden,
shown on its launcher (with no tab, or none selected), a tab open (Files, a file, Changes, a file's diff, Processes,
a file's history),
several tabs, two Files side by side, the folder
not known yet, a folder loading, read or refused, empty, a file loading, shown as text (cut short past what the
gateway previews), as a picture, binary, too large or refused, a download saved or failed, the changes loading, read
or refused, none, the folder in no repository, a diff loading, shown, binary, empty or refused, a file's versions
loading, read, none, off or refused, a version compared, the file itself, not comparable or refused, a restore on its
way, done, refused or overtaken by a change, no process, a process
running, done, failed or stopped, its output shown, a stop on its way or refused, offline.

The panel stands on the right of the conversation, as the sidebar does on its left: the same chrome wash over the
ground, under the window's bar, a hairline on its leading edge, 400 wide by default, resizable from 300 to what the
window leaves it beside the sidebar and the conversation's 360, its width and whether it shows kept between launches;
a window too narrow for the width kept narrows the panel, which comes back to it as the window widens. The bar's last
button shows or hides it ("Show panel", "Hide panel", ⌥⌘B, a panel-right icon), as does View in the menu bar; it
slides in from the window's edge as the sidebar does. The web demo has no panel.

Its head is a row of tabs, 36 high: each an icon (`sm`, muted) and its label (`text-xs`, the text's color at 70%, full
on the selected tab), 28 high, `radius-sm`, the selected one on the foreground at 8%, a wash under the pointer; a
close button (x, `xs`) shows at its end on the selected tab and under the pointer. The launcher is no tab: the panel
opens on it with none, and the plus after them ("New tab") shows it again, no tab selected; the plus shows only while a
tab is selected, as the launcher is already there otherwise. What it opens comes in a
new tab. Closing the last tab hides the panel, which opens again on the launcher. The tabs are the open
conversation's: each conversation keeps its own while the app runs, and a new one's stay with it as its first message
creates it.

The launcher is the panel's empty state, a column 24 from the panel's edges: first what the conversation works in,
rows of 32 with an icon (`md`, muted) and a label in the text's color: its agent (its avatar), its folder (its name;
the full path as a tooltip) and its git branch when it has one. Then "Open", a muted `text-xs` heading, and a row per
view: an icon, its name, and its key at the end in a muted key cap: Files (F), Changes (C) and Processes (P). A press
or the key opens
Files in a new tab, after the others, even when one is open: two Files tabs each keep their folders opened and their
entry selected. Changes and Processes keep nothing of their own, so a conversation has one of each: opened again, its
tab is brought to the front.

The agent can open the panel too, with the tools Hermes offers its own Desktop app, in the open conversation only:
focus_pane shows Files (its first tab brought to the front, else a new one), Changes ("review"), Processes
("terminal") or the sidebar ("sessions"), the panel sliding in when hidden; desktop_preview opens a file in its tab,
a path relative to the conversation's folder, and closes it. A web address it previews shows nowhere, as Talari has no
browser. Its set_theme picks the appearance (Light, Dark or System, as Settings does), and refuses an accent color or
a layout, which Talari has not, pointing the agent to a talari-skin block instead.

Files shows the conversation's folder as a tree: its name over it (`text-sm`, medium) with Reload at the end, then a
row of 28 per entry, indented 14 per level, folders first: a chevron for a folder (turned 90° while open), a folder or
file icon (`sm`, muted) and its name (`text-sm`, truncated in the middle). The selected row takes the
`sidebar-accent` fill, a wash under the pointer. Folders are read as they open, a spinner in place of the chevron
while they are; an empty folder shows "Empty", one that cannot be read "Could not be read", muted rows under it. The
gateway leaves out what a project rebuilds (`.git`, `node_modules`, `dist`...). A press on a file opens it in a tab of
its own (a file already open is brought to the front). A row's context menu: Add to Message, Copy Path, and Download
for a file. While the folder is not known yet the tree waits on a spinner; a folder that cannot be read shows why and
Try Again.

A file's tab is named by the file. Its head, 36 high, reads its path in the folder (muted, `text-xs`, truncated in the
middle), then Add to message (@), Download and Reload, small icon buttons. Text shows read-only in the code editor
(the theme's mono, line numbers, its language's colors), selectable; past the 8 MB the gateway previews, a muted line
over it says it is cut short. Pictures (PNG, JPEG, GIF, WebP) show fitted and centered on the ground. A binary file,
or one too large to preview, shows a file icon, why, and Download. Download asks where to save, as Export does, then
writes the file there; a failure shows as a line under the tab's head. Add to message writes the file's `@file:`
reference into the draft, relative to the folder, and puts the focus in the composer.

Changes compares two ways, picked in its head, 40 high: a segmented control, Repository or Conversation, 16 from the
panel's edge, and Reload at the end. Each Changes tab keeps its pick; with none, it shows Repository, or Conversation
when the folder is in no repository. Both are read-only.

Repository shows what the git repository holding the conversation's folder changed since its last commit, staged or
not, new files included: Hermes' review list. Under the head, a line 28 high: the branch (a git-branch icon, `sm`,
muted, and its name, `text-sm`, medium), then the number of files (muted), the lines added (`success`) and removed
(`destructive`), all `text-xs`; it shows when there is a branch or a file. Then a row of 28 per file, sorted by path: the change's
letter (`text-xs`, medium, centered in 12: M modified in `warning`, A added and U new in `success`, D deleted and !
in conflict in `destructive`, R renamed muted), the file's name (`text-sm`) and its folder after it (muted, `text-xs`,
cut from its start), then its lines added and removed. A press opens the file's diff in a tab of its own (one open
already is brought to the front). A row's context menu: Show Changes, Open File (not for a deleted file), Add to
Message (a file in the conversation's folder, still there) and Copy Path. A folder in no repository says so, a
repository with nothing changed says "Nothing changed since the last commit.", each a muted line under a muted icon at
the view's center; a list that cannot be read shows why and Try Again. Changes and an open diff are read again when
the conversation's turn ends, as its agent may have changed files.

Conversation shows what the conversation's agent changed in its folder since Hermes' oldest checkpoint of it
(`rollback.session_diff`: Hermes copies the folder before the agent's first write of each turn, keeps 20 copies a
folder, and compares the oldest with the files now, so it may include an earlier conversation's changes in the same
folder, and the user's own). Its line under the head: the number of files, the lines added and removed, then "since
the oldest checkpoint" (muted, `text-xs`, truncated). Its rows, menu and diffs are Repository's, the kinds limited to
modified, added, deleted and renamed; a diff Hermes cut (past 4 MB) ends on a muted `text-xs` line saying the last
files are missing. Hermes' `checkpoints.enabled` is off by default and fixed as a
conversation is created, at its first message, so the view reads the agent's config too. A new conversation of an
agent without checkpoints says what it changes will not show, with Turn On Checkpoints, an outline button that writes
the agent's config at once (the conversation then keeps them from its first message); with them, it says its agent
has not changed anything yet. A conversation without checkpoints says so: with Turn On Checkpoints and that they apply
to the agent's new conversations while the agent has them off, or that they were turned on after it started. A
refusal of the button shows under it in `destructive`, `text-xs`. Nothing changed says so, and that Hermes keeps no
checkpoint of a home folder or one above it; a refusal of the diff (a folder in a container) shows Hermes' reason;
each a muted line under a muted history icon at the view's center, its button under it.

A file's diff tab is named by the file, a file-diff icon; the same file's diff since the last commit and since the
oldest checkpoint are two tabs. Its head reads the file's path in the repository or the folder (muted, `text-xs`,
truncated in the middle), then Open file (not for a deleted file) and Reload. The diff shows against the last commit,
or the oldest checkpoint, in one column: the deleted lines over the added ones, both line numbers, the theme's mono, the language's
colors, added lines on `success` at 10% and deleted ones on `destructive` at 10%, the words changed at 25%, a bar of
the full color at the gutter's edge, long lines wrapped, unchanged runs folded into a separator (the foreground at 4%)
that opens on a press. A new file reads all added, a deleted one all removed. A binary file says there are no lines to
compare; a file with no changes left says so.

A file's history shows the versions of it that the conversation's checkpoints keep, to compare and put one back. It
opens in a tab of its own, named by the file with "history" after it and a history icon, from Version history in a
file's head and in a diff's (not for a deleted file), and Version History in a changed file's menu, for a file in the
conversation's folder once the conversation runs live. Its head reads the file's path in the folder, then Open file and
Reload. A row of 32 per version, newest first, at most five in view before it scrolls: when it was kept, to the second
(`text-xs`, tabular), why in muted text (Before an edit, Before the command..., Before a restore), and "Current" in a
muted chip at its end for the one the file is; the version compared on the foreground at 8%, the first that differs from
the file until one is pressed. Under a hairline, the version compared with the file: the diff restoring it makes,
drawn as a file's diff is, or "This version is the file as it is now", its text when Hermes cannot compare them (why,
muted, over it), its picture, or why neither shows. At the foot, over a hairline, Restore This Version (outline, `sm`,
at the end; off for the file itself), and how the last restore went above it: done in muted text, refused or overtaken
in `destructive`. A restore asks nothing: Hermes keeps the file as it was first, which shows as a version to bring back.
The version restored stays picked, and the list is read again, as after each turn.

Processes shows what the conversation's agent started in the background (the terminal tool's `background`), read
every 2 s while it shows: its head says "Processes" and how many run (muted, `text-xs`), Reload at the end. Then a row
of 32 per process, running ones first, then the newest: a chevron, a dot of 8 (`success` while it runs, the muted
foreground at 50% once done or stopped, `destructive` when it exited with a failure), its command in the theme's mono
(`text-xs`, cut at its end), and at the end how it stands (muted, `text-xs`): "Running for 3m", "Done", "Stopped",
"Exited with 23". Stop (a square, small icon button) follows a running process's row, a spinner while it goes; a stop
refused shows why in a `destructive` line under it. A press on the row shows the end of its output under it, in a well
192 high on the foreground at 4%, `radius-md`, the theme's mono at `text-xs`, selectable, resting at its newest line
and staying there as lines come. Nothing in the background says so, a muted line under a muted icon at the view's
center; a list that cannot be read shows why and Try Again.

| Change | Motion |
| --- | --- |
| Panel shown or hidden | It slides from the window's edge as the sidebar does: the spring with no bounce, `slow`; the conversation narrows or widens with it |
| Panel resized | Follows the pointer, no motion |
| Tab opened | It appears at the end of the row and is selected at once; its content replaces the other's at once |
| Tab selected | Its fill and label change, `instant`; the content swaps at once |
| Tab closed | It leaves and the others close the gap: `LayoutAnimation`, `base`; the tab before it is selected |
| Pointer over a tab | Its wash and close button fade in, `instant` |
| Launcher shown (New tab) | The selected tab's fill goes, `instant`; the launcher replaces its content at once |
| Launcher's view opened | Opened as a tab is: at the end of the row, selected at once; Changes or Processes already open is selected at once |
| Last tab closed | The panel slides out as when hidden |
| Folder opened or closed | Its chevron turns 90°, `fast`; the rows under it come in or leave with the tree's own spring (`reveal`) |
| Folder being read | A spinner (`xs`) in place of its chevron, until its rows show |
| Row hover and select | Wash `instant`; the selected fill at once |
| File loading | A spinner at the tab's center after 200 ms, then the text or picture at once; a picture fades in, `base` |
| Turn On Checkpoints pressed | The note changes at once to the one with checkpoints on; it comes back with the refusal under its button if the gateway refuses |
| Changes' scope picked | The segment's fill moves at once; the other list replaces this one at once, a spinner first if it was never read |
| Changes or a diff loading | A spinner (Changes under its head, a diff at the tab's center), then the rows or the diff at once |
| Changes read again (Reload, a turn's end) | The rows shown stay while they are read, then change in place |
| Separator opened | The unchanged lines show at once |
| Processes read again (every 2 s) | Each row's status and output change in place; a process new or gone comes or goes at once |
| Process output shown or hidden | Its chevron turns 90°, `fast`; the well shows or goes at once |
| Process stopped | Stop turns to a spinner until the gateway answers, then the row reads "Stopped" and Stop goes |
| Download | Download turns to a spinner while the file comes and is written, then back, `fast` |
| Download or read failed | The line under the head shows, color only |
| Reload | What shows stays while it is read again, then changes in place |
| Reduced motion | All of the above instant; spinners rest |

### App menu and updates

The menu bar is the app's own, laid out as a Mac app's: Talari (About, Settings ⌘,, Check for Updates, Hide, Hide
Others, Show All, Quit), File (New Conversation ⌘N, then Export as Markdown ⇧⌘E and Pin or Unpin Conversation), Edit (Undo, Redo, Cut, Copy, Paste, Select All, then Search Conversations ⇧⌘F),
Conversation (Retry Last Message ⌘R, Undo Last Message, then, where the system recognizes speech, Dictate ⇧⌘D), Agent (with more than one agent, the sidebar's filter: All
Agents ⌃⌘0, then the gateway's agents ⌃⌘1 to ⌃⌘9, the current choice checked; then Agent Settings ⇧⌘A; only on a
gateway that lists agents), View
(Command Palette ⌘K, then Hide Sidebar or Show Sidebar ⌘B, Enter Full Screen), Window (Minimize, Zoom, Talari ⌘0, Close) and Help (Talari on GitHub, Report
an Issue). The app's commands are the ones its buttons and shortcuts run, disabled on the connect page; searching with
the sidebar hidden shows it first.

Updates gather in one place, the window bar's Updates button, left of the connection's status: Talari itself, Hermes
on each gateway's machine ("Hermes on" and the gateway's name once several are kept), and on each agent the skills with a newer version, the talari-skins skill the app ships and those it took from Hermes' skills
hub. Task: bring them up to date. Object: what has a newer version. States: nothing to update (no button), some
(the button: a circle with an arrow down and how many), checking, an agent's skills updating, updated (and the skills
Hermes kept, edited on the gateway), failed, a check that failed, opened from the menu with nothing to update.
The button opens a popover under it (320 wide): "Updates", with Update All on the right when two things or more
can update, then a row each: Talari first (the app's icon, "Talari", its version and the new one, `0.18.0 → 0.19.0`),
then Hermes (its own app icon, light or dark as the window shows, "Hermes", its version and how far behind, `0.14.2, 4 new commits`), then
each agent in the gateway's order (its avatar, its name, the skills to update, three named at most, "and 2
more"), each with Update on the right. An agent's Update runs Hermes' update of its hub skills and writes the app's
talari-skins over its old copy; the row says "Updating…" by a spinner, then "Updated" by a check (with the skills
Hermes kept as they were edited on the gateway, muted, not offered again until the next launch), or the refusal in red
and Retry; an updated row goes as the popover closes. Talari's Update opens NSH's
update window, with the version's notes, the download and Install and Relaunch. A footer says when it last checked
("Checked just now", "Checked 5 min ago", "Checking…"), the agents that could not be checked, and Check Again.
Hermes' Update asks first ("Update Hermes?": it updates on the gateway's machine, then restarts the gateway, every
agent going offline for a moment, here and on its other apps and chats; work running now finishes first). Its row then
says "Updating…", or "Waiting for 2 running tasks to finish (30 min left)" with Cancel (while Hermes can still cancel)
and Update Now, which asks again ("Stop the running work and update now?") and stops that work; then "Restarting the
gateway…" while it does not answer (four minutes at most, else "The gateway did not come back. Check the machine it
runs on."), then "Updated to 0.14.3" by a check. A cancelled update goes back to Update; a refused one says why in red,
with Retry. Hermes installed otherwise than from git cannot update from Talari: its row gives the command that updates
it where it runs, and Copy Command. Update All leaves Hermes out: it restarts the gateway, so it asks on its own row.
Opened from Check for Updates with nothing to update, it says "Everything is up to date." Hub updates run one at a
time (Hermes runs them as one action of the gateway), so Update All runs the agents in turn, Talari last. Check
Again and Check for Updates ask GitHub about Hermes again; the quiet checks take Hermes' own answer, kept a day.
Checks run when the gateway is ready, at most once an hour, every six hours, and from Check for Updates, which opens
the popover; on the connect page, Check for Updates opens NSH's window as before. Talari's version comes from the
GitHub releases, signed; a version skipped in NSH's window does not show, and when the user let updates install by
themselves there, the update installs as the app quits without a row. Development runs and the web demo never offer
Talari. Agent Settings keeps its own talari-skins line.

Closing the window (its close button, ⌘W) hides it as a Mac app's: Talari stays in the Dock, still following its
conversations (chimes, notifications, the Dock's count), and the Dock's icon, a notification, Window > Talari or a
workspace command brings the window back as it was left, on the same conversation, draft included. A window closed in
full screen leaves it first. Quit (⌘Q) ends the app.

| Change | Motion |
|---|---|
| Updates button appears | Fades in (`duration.base`); it goes at once |
| Updates popover | Opens from under the button: fades and grows from 97% (`duration.base`); closes faster |
| A row updated | Its spinner turns to a check; the row goes as the popover closes, or at the next check |
| Window closed | The system hides it (its own animation); a full screen window first leaves full screen |
| Window brought back | The system shows it, as it was left |

### Menu bar icon and shortcut

Task: reach Talari from any app, its window closed or behind others. Object: the app. States: the icon shown or not, a
shortcut picked or off, the shortcut refused (another app holds it), disconnected, conversations waiting on the user,
unread runs in the Inbox.

While Show in menu bar is on (Settings, General; on by default), Talari's symbol (its three bars, drawn by the system in
the menu bar's text color) sits in the menu bar, with the number of conversations waiting on the user beside it, as the
Dock counts them; its tooltip says Talari. A click opens its menu: New Conversation (with the shortcut's keys), Inbox (with
its unread count: "Inbox (2)"), then, under a separator and a disabled header "Waiting on You", the conversations
waiting on the user by title (five at most), each opening it; then Show Talari, Settings, and Quit Talari after a
separator. Disconnected (the connect page), only Show Talari and Quit Talari. Each item brings the window forward first.

The keyboard shortcut (Settings, General; ⌥Space by default, or off) works from any app: it brings Talari forward on a
new conversation, the composer focused, the draft of a new conversation already open kept. Pressed again while Talari
is in front on that empty new conversation, it hides Talari, as Spotlight does. Disconnected, it brings the window
forward. A shortcut another app holds is refused: Settings says so under its card, and the picker stays on it so that
another can be picked.

| Change | Motion |
|---|---|
| Menu bar menu opened | The system's menu |
| Shortcut pressed | The system brings the window forward (its own animation); the composer takes the focus at once |
| Shortcut pressed again | The system hides the app |

### Notifications

While Talari is not the active app, a conversation the window opened notifies when the agent waits on the user and when
its turn ends: the conversation's title (its agent's name before it has one), then "Asks to run" and the command, the question, the
reply's first words without Markdown, or the error, after its agent's name and a colon once the window lists several
agents ("Atlas: Asks to run npm test"), with " · " and its gateway's where another gateway's agent has that name. A turn the user stopped says nothing. Each conversation has one
notification, the next replacing it; it goes once the window is in front on that conversation, and pressing it opens
the conversation. The system asks whether Talari may notify after the first message the user sends, never at launch. A scheduled run that ends
notifies the same way, with the "replies" preference: the task's name, then the run's first words, after its agent's
name as above; pressing it opens
the run. Runs that ended before the app connected do not notify.

### Settings

Task: choose how Talari looks and what it tells you, and look after the gateway it uses.
Object: the app's preferences and the connection. Always available: closing the window (Escape, its close button). States: each page, each appearance, the shortcut refused, opening at login unavailable or refused, notifications not
yet allowed, allowed, refused in System Settings or unavailable (development builds), connected, connecting,
reconnecting, token refused, a new token being checked, refused or not saved, saved, a shortcut being recorded,
one refused, one changed from its default.

A window of its own (Settings ⌘, in the Talari menu, or the Settings row across the foot of the sidebar), 800 by 540 (three theme tiles to a line, filling it), centered on
the main window, above it and closing with it, not resizable. Opening it again brings it to the front on the page it
shows, unless a page was asked for. A 200 wide sidebar on the `sidebar` surface lists the pages with their icons
(General, Appearance, Notifications, Voice, Shortcuts, Gateway), then, after a gap, an Agents row whose trailing arrow says it opens another window:
it brings Agent Settings to the front on the agent it showed, Settings staying open, and its tooltip names the window
and its shortcut (Agent Settings ⇧⌘A). It shows only while the gateway lists agents, as the Agent menu does; the detail carries the page's title in its bar and a centered column (560 at most) of
inset-grouped cards: `card` surfaces with a border, rows 40 high or more split by inset hairlines, a muted footnote
under a card. Switches and choices take effect at once and are kept between launches. It opens on General the
first time.

- **General.** Quick Access: a card of two rows. Show in menu bar, a switch, its line saying what the icon offers;
  Keyboard shortcut, its line saying what it does from any app, and at its end a picker: Off, ⌥Space (the default),
  ⌃⌥Space, ⇧⌥Space, ⇧⌘Space. A shortcut another app holds shows under the card, in `destructive` ("Another app uses
  ⌥Space: pick another one."). Startup: a card of one switch, Open at login, read from the system each time the page
  shows (the user may change it in System Settings); where the app cannot open at login (a development build), the
  switch is disabled and its footnote says so. A refusal of the system shows under the card, in `destructive`.

- **Shortcuts.** The app's commands with a keyboard shortcut, a card for each menu of the menu bar that has some, in
  its order (Talari: Settings, Check for Updates; File: New Conversation, Export as Markdown, Pin Conversation; Edit: Search
  Conversations; Conversation: Retry Last Message, Undo Last Message, Dictate; Agent: Agent Settings; View: Show or
  Hide Sidebar; Window: Main Window). Each row: the command, and at its end its shortcut in a field 120 wide (the
  keys as the menu shows them, `⇧⌘E`, or "None", muted), then Reset (a rotating arrow, its tooltip "Reset to ⌘N")
  while it differs from its default. Pressing the field records: it takes a `primary` ring and reads "Type a
  shortcut", then takes the next key pressed with its modifiers; Escape stops without a change, Delete or Backspace
  leaves the command without a shortcut, a click elsewhere stops. A shortcut needs ⌘ or ⌃ (or is a function key), so
  that it types nothing in a field; one macOS or the Edit menu keeps (⌘Q, ⌘H, ⌘M, ⌘W, ⌃⌘F, ⌘Z, ⇧⌘Z, ⌘X, ⌘C, ⌘V,
  ⌘A, ⌘Tab, ⌘Space, ⌘`), the Agent menu's ⌃⌘0 to ⌃⌘9, another command's, or the shortcut that shows Talari from any
  app is refused, and the row says by what under its label, in `destructive` ("⌘K is taken by Command Palette."),
  while it records. A shortcut takes effect at once, in the menu bar, the workspace's keys and the tooltips and
  hints that name it, and is kept between launches. After the menus, a card with Show Talari from any app, whose
  General button opens the page where that shortcut is set; under it, Reset All to Defaults (ghost) while one
  differs. The page is the Mac app's: the web leaves it out.

- **Appearance.** Theme: a card of tiles, three to a row in equal columns (a preview at 7:4), Talari (the default), Hermes Skin, then the Talari skins
  (Ciel, Rivage and Plume ship with the app), each a small window in that theme's colors (its sidebar's rows, a
  message, the composer and its send button, in the appearance shown, or the only one a skin has) over its name and a
  line: Talari's own colors, the skin of the open conversation's agent by name (Hermes' stock skin when it has none of
  its own, and then Talari's colors show), or what a Talari skin does. A Talari skin's tile draws its background, still,
  under the window's conversation side, as it is now (the time of day, the season). A skin added by the user offers
  Export Skin… and Remove Skin in its tile's context menu. The picked tile takes a `primary`
  border of 2, the others a `foreground/10` one, `foreground/15` under the pointer. Hermes Skin follows the open conversation's agent (a new
  conversation's: the agent it starts on). The card's footnote says so, and how many of the skin's colors were moved
  to stay legible (text at 4.5:1 on the background, the primary and signals at 3:1). Under the tiles, in the same card,
  a row for the skin the user added that is picked (its name, its author, Export…, which saves it where the user picks
  as a `.talari-skin` file with its pictures and videos, to share, and Remove, which asks first), then Skins: Add
  Skin (the system's file picker, `.talari-skin` or its plain JSON) and Add from Link (a dialog asking for the https
  link of one, which says there why a link is refused); then Shared skins (not on the web): More Skins… opens a wide
  dialog listing the skins people share on talari.dev, read from its index each time it opens (a spinner, then
  "Talari could not reach talari.dev." with Try again), in a list of fixed height between two `border` lines, scrolled:
  each row the window under that skin (160 wide, 1920:1360, the capture of the appearance shown, `muted` without one),
  its name, its author and weight, its line, and Add (`primary`: downloads it, keeps it and picks it), Use once added,
  In Use (disabled) while it is picked; why one is refused shows under its line in `destructive`. The dialog's Share
  Yours… opens the Skins page where sharing one is explained; then Skins by Hermes: an agent with the Talari Skins skill
  writes skins in its replies, and the row acts on the open conversation's agent, at once: Install on Noa while it lacks
  the skill, Update on Noa while its copy is older (both a spinner while the gateway writes it, a refusal in the row's
  line in `destructive`), else "Installed on Noa" in `muted-foreground`; nothing while Talari reads it. A skin file dropped on the card adds it too, the card taking a
  `primary` ring while one is over it. A skin added is kept in the app's data, with its pictures and videos, and
  picked; one with the id of a skin added before replaces it; a file that cannot be read, or whose shader does not
  compile, says why in the card's footnote, as an export that fails does. Removed while picked, Talari's colors come back. Then Colors: System (the default,
  following macOS as it changes, Auto included), Light or Dark, a segmented control whose picked segment is `primary`.
  A skin with one palette only shows in its own appearance whatever Colors says, and Colors' line says so. Then
  Replies: Plain (the reply's text straight on the ground) or Bubble (the default: its text, each passage between skin
  cards, in a bubble of `background` at 85%, `radius-bubble` with its bottom left corner `sm`, left-aligned, so a busy
  ground stays behind it), a segmented control as Colors. In Bubble, the rest of what the conversation writes straight
  on the ground takes the same `background` at 85%: a pill under a line (the "Worked for" line, Working, a reply's
  actions, Stopped, a command's line, "reads it after this step", the attachments being sent, Reasoning closed), the bubble's shape under
  Reasoning opened and an error,
  and the card's own shape under a tool's card and a command's output.
  Background: Picture, behind the main window's conversations, with Choose Image (the system's image picker; the image
  is scaled down to 2560 pixels on its longer side and kept in the app's data, not on the gateway) and Remove when one
  is set, a thumbnail of it leading the row (while a Talari skin with a background of its own is picked, its line
  says the skin's background shows and a picture takes its place); with a picture, Dots, a switch, off by default: the
  picture drawn as a screen of dots fading into the `background` toward the window's bottom, as a skin's `halftone` and
  `fade` draw it (the thumbnail stays the picture as it is); then Frosted Glass, a switch, off by default: the
  desktop shows through the main window, blurred by the system, where its ground would be the `background` alone
  (disabled, its line saying why, while a picture or a skin's background covers the window); then, with a picture, a
  skin's background or the glass, Veil, a slider from 0 to 90% (by steps of 5) with its value after it: how much of the
  theme's background covers it, so text keeps reading on it, the skin's own (60% for a picture, 5% for one in dots, 40% for the glass)
  until it is moved; then Sidebar and Bar, the same slider: how much of the theme's background washes the sidebar and
  the window's bar over their blur, 20% until it is moved, in light and dark; at 0 they
  are the ground blurred, as the conversation shows it, apart only by the blur and their hairlines. A picture that cannot be read, or a
  skin's background the GPU refused, says so in the card's footnote.
- **Notifications.** Play sounds (the chimes); notify when an agent needs you (an approval, a question) and when a reply
  is ready (a turn ends or fails), each its chime and its notification. The footnote says where macOS stands: Talari
  may notify (how they look is set in System Settings), it has not asked yet (with Allow Notifications), it was refused
  there, or this build cannot notify.
- **Voice.** Dictation: Language, the language the user speaks when dictating, a select (as Agent Settings' voice) on
  Automatic (the Mac's language, named after it) unless one was picked, its list with Automatic first, then the Mac's
  preferred languages and all the others, each group under its header; while this build cannot dictate, the footnote
  says so. Then, while the gateway lists agents, Reading Aloud: Read replies aloud, a switch (off at first) whose
  detail says each reply in the open conversation is read by its agent's voice as it ends, then a divider and Voices,
  its detail saying each agent reads with its own voice, picked in Agent Settings, and Agent Settings (`sm`), which
  opens that window on General.
- **Gateway.** Gateways, the ones Talari keeps, each connected, their agents and conversations listed together in the
  workspace, each token in the keychain under its address: a row each, its name over its address, then its own
  connection's state, as the workspace's header says it (Connecting, Connected, Reconnecting with Retry, Token
  refused), without Working; a gateway Talari has no connection to (its token lost from the keychain) shows Connect
  instead, which asks for its token in Update Token. A gateway reached over SSH shows `ssh://you@server`; while its
  server cannot be reached, why (ssh's refusal, said for the user) under its address; it has no Update Token, as its
  token is read on the server each time its tunnel opens. Each row's menu: Update Token, a dialog whose new session token
  the gateway checks before it replaces the one in the keychain, the connection moving to it without leaving the
  workspace; Rename (its address until then); and Remove, asking first (its token goes with it), after which its
  agents and conversations leave the workspace; the last one connected gone, the window closes and the connect page
  shows, listing the gateways left. Add Gateway, the card's action, is a dialog: Connect With (Address or SSH) as on
  the connect page, then address and session token, or the server, and an optional name, checked as the connect page
  does, then kept and connected to; a gateway that is a kept one's Hermes at another address (its server over SSH,
  say) is refused, its field saying which. Above Gateways, when the session token `hermes webapp` writes is on this Mac and no
  gateway kept has its address (looked for as the page shows), On This Mac, as on the connect page: Hermes, its address
  and Connect, which keeps it as This Mac beside the others; once it is kept, the card leaves.

In a browser, which has one surface, the window is a panel over the main one at its size (as much of it as fits),
over the `overlay` scrim, Escape and a press outside closing it; Agent Settings shows the same way. General is left out
(what it sets is the desktop's) and the panel opens on Appearance; Background keeps only its veil, over a skin's
background (no picture is kept), and a skin added lasts the visit; Notifications keeps only its sounds (a browser
tab does not notify); Voice says dictation is in the Mac app and leaves out Read replies aloud (the demo's agents have
no voice); Gateway shows where it is connected, In your browser,
and the state only, its footnote saying the gateway is scripted in the browser.

A refused token says so in the workspace's header with Update Token, which opens this page. A token or a connection
refused says the same here as on the connect page.

| Change | Motion |
|---|---|
| Window opens or closes | The system's own window animation |
| Page picked | The sidebar row's fill and the detail swap at once (sibling pages never slide), scrolled to the top |
| Agents pressed | Agent Settings comes to the front with the system's window animation; Settings keeps its page |
| Switch flipped | Track color and thumb slide, `fast` |
| Appearance picked | The segment's fill moves to it, `instant`; every window takes the new colors at once |
| Theme picked, or the open conversation's agent has another skin | The `primary` border moves to the tile, `instant`; every window takes the theme's colors at the next frame, no fade |
| Pointer over a tile | Its border turns `foreground/15`, `instant` |
| Shortcut field records | Its `primary` ring fades in (`duration.fast`) |
| Skin file dragged over the Theme card | The card takes a `primary` ring at once; it goes when the drag leaves or drops |
| Skin added | Add Skin (or the link dialog's Add) shows a spinner while the skin is read and kept; its tile appears at the end of the tiles and takes the `primary` border at once, every window takes its colors at the next frame |
| More Skins opens or a gallery skin added | The dialog's own motion; while the list is read a spinner at its center; a row's Add shows a spinner while the skin downloads and is kept, then reads In Use at once, its tile appearing and every window taking its colors at the next frame |
| Skin exported | The system's save dialog; nothing moves in the card, a failure's line appears in its footnote, color only |
| Skins by Hermes' Install or Update pressed | A spinner replaces its label's icon while the gateway writes the skill, then "Installed on Noa" at once; refused, its line in `destructive`, color only |
| Skin removed | Its tile leaves at once; picked, the Talari tile takes the border and Talari's colors come back at the next frame |
| A Talari skin's picture loads | Its effect and its sprites wait for it over the skin's color, then fade in with it, 240 ms; at once under reduced motion |
| A Talari skin's moment changes (time of day, season) | Its colors change at the next frame, no fade; its shader moves on its own |
| The open conversation's agent starts or stops working, waits or fails | The skin's shader takes the agent's activity over 360 ms, easing in and out; nothing else moves |
| The pointer moves over the main window | A skin's shader that reads `pointer` follows it within about 180 ms, easing out; it stays where the pointer left the window. Previews (tiles, cards) read the middle |
| The user types in the composer | `typing` rises to 1 over 160 ms; 700 ms after the last key it falls back to 0 over 1.2 s |
| The open conversation's reply comes in | `speaking` rises to 1 over 120 ms with each piece; 500 ms after the last one it falls back to 0 over 900 ms |
| The open conversation's reply ends | `done` jumps to 1 and falls back to 0 over 1.8 s, easing out (not for an interrupted or failed turn) |
| The open conversation's agent works | `busy_time` runs one second a second, linear, while Talari is the active app and the ground's shader reads it; it stops where it is when the agent stops, and goes on from there |
| A skin's emblem | Its dots swell and shrink a little in a slow wave across it, about 6 s a turn; it stands still while Talari is not the active app and with Reduce Motion. It shows once its picture is read, at once |
| A skin's sprites | Each plays its frames at its `fps`, linear, in steps; `bob` (1.4 s, 5% of its height), `float` (4.2 s, 10%), `sway` (3.2 s, 3° each way from its feet) and `breathe` (3.6 s, 3.5% taller) go there and back, easing in and out, from a random point; a walk goes there and back at an even pace, turning at each end. They stop where they are while Talari is not the active app, with Reduce Motion and in a tile's preview, and go on from there. A sprite shows once its picture is read, fading in over 240 ms |
| Background picture picked | Choose Image shows a spinner while the picture is kept; the main window's ground fades to it, `base`, and Veil appears under Picture at once |
| Dots switched | The picture becomes dots fading into the `background`, or the picture again, at once; Veil moves to its default at once unless the user moved it |
| Frosted Glass switched | The main window's ground becomes the blurred desktop under the veil at once, or the `background` again; Veil appears or leaves at once |
| Background picture removed | The ground goes back to the `background` at once; Veil leaves at once |
| Veil dragged | The ground follows frame by frame; the value after the slider with it; kept when the drag ends |
| Sidebar and Bar dragged | The sidebar's and the bar's wash follow frame by frame; the value after the slider with it; kept when the drag ends |
| Token being checked | Save keeps its size, spinner replaces the icon |
| Token refused or not saved | Error line under the field, color only |
| Token saved | The field empties, "Saved" shows beside Save, the status turns Connected, color `instant` |
| Another gateway's Connect pressed | It keeps its size, a spinner replaces its label's icon; accepted, the status moves to its row and the workspace shows the new gateway's lists at once; refused, the error line under its row, color only |
| Add Gateway, Update Token, or Remove, asked | The dialog: scrim fades and the panel rises 8pt from 0.97, `base` ease-out; leaves fading, `fast` |
| Reduced motion | All of the above instant |

### Agent Settings

Task: shape the gateway's agents: what they are called, how they look, what they are for, the model they start on,
who they are (their personality), what they remember (their memory), what they can use (their skills, tools and MCP servers), what they do on their own (their scheduled tasks) and what they spent (their usage). Object: an agent, as the gateway's profile holds it. Always available: closing the
window (its close button, ⌘W), picking another agent and another of its sections, making a new agent. States: no agent listed (disconnected), an agent
picked, a new agent being named, made or refused, its picture being sent or refused, a name or description being saved or refused, its model list loading or
failed, a model asking to be confirmed, its personality loading, failed, unchanged, edited, being saved, refused, or
changed on the gateway meanwhile, its memory loading, failed or empty, an entry being changed, removed or refused,
changed meanwhile or too long, all of it being forgotten, its tools loading or failed, on the defaults or its own, a switch being saved or
refused, a reset asking to be confirmed, an agent asking to be deleted, being deleted or refused, no MCP servers, no skills, a search with no match, the Skills tool off,
the Talari Skins skill being read, unread, missing, older, installed, being written or refused, the hub loading or failed, searched,
its search running, failed or with no match, a source not answering in time, a hub skill's details loading or failed, its safety
being checked, safe, cautioned or dangerous, a hub skill being installed, installed, blocked by the scan or refused, one being removed or refused, its scheduled tasks loading,
failed or none, one running, paused, done or whose last run failed, one being made, changed, run now, removed or refused, its usage loading, failed,
or empty for the period, its cost estimated or nothing billed.

A window of its own (Agent Settings ⇧⌘A in the Agent menu, or Agent Settings at the foot of the sidebar's filter menu), 860 by 640 the
first time, centered on the main window, above it and closing with it, resizable down to 720 by 520. Opening it again
brings it to the front; asked from the filter, it shows the filter's agent. A 220 wide sidebar on the `sidebar`
surface lists the agents in the gateway's order as a tree, each gateway's under its name (a muted `xs` header) once
several are kept: each agent a row 44 high with its avatar, its name, its
model (muted, after its provider's logo, as in the agent menus) and a chevron at its end, which unfolds its sections under it, rows 28 high lined up with its name:
General, Personality, Memory, Skills, Tools, MCP Servers, Schedules and Usage. The picked section is on the selection fill (the agent's row instead, while it is folded).
Pressing an agent's row shows that agent on the section shown and unfolds it; pressing the shown agent's row folds or
unfolds it. Each agent stays folded or unfolded as left while the app runs; the shown one is unfolded the first time.
The default agent shows the first time, on General, and an agent the gateway no longer lists gives way to it. At the
sidebar's foot, under a hairline, New Agent (a plus, `ghost`, the sidebar's width) opens a dialog: Name (free text,
the title the Hermes app shows) with, under it, the id Hermes will know the agent by, made from the name (lowercase
letters, digits, `-` and `_`, 64 at most: "Hermes knows it as `work-assistant`"), or why it cannot be one (no letter
or digit, taken by another agent, kept by Hermes); Description, optional, as General's; with several gateways kept,
Gateway, a select of them, on the shown agent's gateway at first. Create (`primary`) is disabled
until the id can be made, shows a spinner while the gateway makes the agent (it copies Hermes' skills in, which can
take a while), then the dialog closes and the new agent shows in the tree, unfolded, on General. A refusal shows under
the fields, in `destructive`, the dialog staying open. The new agent starts with Hermes' bundled skills, the default
toolsets, and the keys and model of the gateway's own profile. The
detail's bar says where it is: the agent's name, a chevron and the section (muted). The window lasts while the gateway
is connected; disconnecting closes it.

- **General.** The same centered column of inset-grouped cards as Settings (560 at most). The agent's card: its avatar, 56 across, with Choose Image (the system's image picker; the image is
  scaled down to 512 pixels on its longer side before it is sent, shown covering the disc) and Remove when it has
  one; Color, the disc's behind its initial wherever it shows while it has no picture (the row says so): Automatic (the color the gateway's order gives the agent,
  under a sparkles icon in `profile-foreground`) then the six hues, discs 16 across in a ring of 2, `primary` around
  the picked one, `foreground/15` under the pointer, each named in a tooltip and for screen readers (Automatic: the
  color it gives and why, "Automatic: Blue, from its place among the agents"). It is kept with the agent where the Hermes
  app keeps its color, so the Hermes app shows it too, and a color the Hermes app picked shows as the nearest hue; Name, the title the Hermes app shows (empty, the agent takes its display name back); Description, the one or
  two sentences Hermes routes work by, in a field three lines high that scrolls past them (Shift-Return breaks a
  line), its help saying Hermes reads it to pick this agent for a task. A field is saved when Return is pressed or the focus leaves it, if it changed; once the gateway took it, its
  help line says Saved for 2 seconds (a check in `success`, the text muted, read out by screen readers), then its
  help comes back; a refusal shows under it instead.
  Then Default model, the model a new conversation of this agent starts on: the model button of the composer, its
  popup under it when there is room and lined up with its end, without the reasoning section; a costly pick asks
  first in a dialog, as a conversation's does. Every change shows at once in the sidebar, the composer and the menus.
  Then a card of one row, Voice, the voice the agent's replies are read aloud with (its config's `tts`, read from
  `/api/config` and merged over by a `PUT` of the voice alone). With Edge, Hermes' default provider, its detail says to
  pick one that speaks the user's language, or a Multilingual one, and the row ends with a select: a button naming
  the voice (its name, its language) with up-down chevrons, whose list opens under it, lined up with its end, 256 wide
  and 320 tall at most, a search field (by name or language) over the voices grouped by language, Multilingual first,
  the agent's on the selected row; a voice Talari does not list keeps its id on the button. Another provider is only
  named (its voice is set in Hermes). Then Listen, a speaker that reads a sentence in the voice's language with it, as
  Read Aloud does (a spinner while it is made, a square, Stop, while it plays). A voice picked shows at once and stops
  the sample playing; a refusal puts the old one back and shows under the card, as a sample that fails does. While the
  config is read the row holds a small spinner; a failed read says so with Try Again.
  Then a card of one row, Reactions, a switch (its config's `display.message_reactions`, off unless set, read and
  written as the voice is), its detail saying the agent sees the emoji the user leaves on messages and can react to
  them. It moves at once and comes back if the gateway refuses, the refusal under the card; it holds a spinner and a
  failed read as the voice's row does.
  Then a card of one row, Checkpoints, a switch as Reactions is (its config's `checkpoints.enabled`, off unless set,
  or the older `checkpoints: true`), its detail saying Hermes keeps a copy of the files before the agent changes them,
  so the panel's Changes shows what a conversation changed, and that new conversations follow it.
  Last, for any agent but the default one (Hermes keeps it), a card of its own: Delete Agent, its detail saying its
  conversations, personality and settings go with it, and Delete Agent in `danger`, which asks first in the
  confirmation dialog. Delete Agent shows a spinner while the gateway deletes it (it stops what runs for the agent
  first, which can take some seconds); then the window shows the default agent, the agent's conversations leave the
  sidebar, an open one of them gives way to a new conversation, and a filter or a new conversation on it goes back to
  all agents or the default one. A refusal shows under the card, in `destructive`.
- **Personality.** The agent's SOUL.md, the text Hermes reads first in every new conversation: a column 720 at most
  that fills the detail's height, an editor on the `card` surface with a border (14 text, 24 lines, 16 in on each side, its own scroll
  bar against the border: a 6 thumb, `foreground` at 25%, 8 and at 40% under the pointer, shown while the text scrolls or the
  pointer is over it, fading in `instant` and out `base` after 1.2 s),
  read from the gateway as the section shows the agent (a spinner meanwhile, a line and Try again if it fails). Empty, its
  placeholder says Hermes then speaks as its default self. Under it, a muted line: the text's length in characters,
  out of about how many Hermes reads on the agent's default model (6% of its window, 20,000 at least) when the model
  list knows that window ("Hermes keeps the start and the end, and leaves out the middle" in `destructive` past it), and that new conversations start with it while
  the ongoing ones keep theirs; then Revert and Save (`primary`), both disabled while the text is the gateway's. Once
  saved, the line says Saved for 2 seconds, as a field's does, then the count comes back. Save
  (or ⌘S in the window) reads the gateway's text again first: when it changed meanwhile, a dialog says so and offers
  Keep Theirs (the editor takes it) or Replace (the edit is written over it). A refusal shows in the line, in
  `destructive`. An edit not yet saved stays with its agent while the app runs, through other agents, sections and the
  window closing; Revert drops it, once confirmed in the confirmation dialog.
- **Memory.** The same column as General: what the agent keeps between conversations, the entries Hermes writes
  itself with its memory tool (`USER.md` and `MEMORY.md`, read through `/api/learning/graph`). A muted line says so, and
  that a wrong one can be changed or removed; when the agent also remembers through a memory provider (Honcho,
  Mem0...), a second line says that one keeps its own memories, which Talari does not show. Then two cards: About You
  (`USER.md`: who the user is, how they like to work) and Its Notes (`MEMORY.md`: what it learned of its work and its
  machines), each entry a row of its text (14, selectable, wrapping to six lines at most, which end with an ellipsis past
  them; Edit shows the whole of it), with at its end, on its first line, a menu button (an ellipsis) holding Edit and, after a separator,
  Remove (destructive), which asks first in the confirmation dialog. An empty card says so ("Nothing about you yet.",
  "No notes yet."). Under the cards, a muted line: new conversations start with these, the open ones keep what they
  started with; a refusal takes its place, in `destructive`. Edit opens the app's dialog, Edit Memory, large (as a hub skill's details), on one field
  (Memory, taking the dialog's height, scrolling past it with the Personality editor's bar; Shift-Return breaks a line) holding the entry's whole text; an entry Hermes cut
  for the graph shows a spinner in its place until the whole of it is read, and a line with Try again if that fails, Save
  disabled meanwhile, as saving the cut text would drop the rest. Save (`primary`) checks it is
  not empty (it says to remove it instead), then shows a spinner while the gateway takes it. Hermes refuses an entry
  that would take its file past its limit (the line says how long it would be and its limit, under the field), and
  one that changed since it was read: the dialog closes, the entries are read again and the line says so. Last, while
  it remembers anything, a card of its own: Forget Everything, its detail saying the conversations stay, and Forget
  Everything in `danger`, which asks first in the confirmation dialog; both cards then say they are empty. Read as the
  section shows the agent (a skeleton after 400 ms, a line and Try again if it fails), and again, over what shows,
  each time it shows the agent again: the agent writes these during its conversations.
- **Skills.** The same column as General. First a card of one row, Talari Skins: the skill that teaches the agent to
  theme Talari (`skills/talari-skins`), shipped with the app and written to the agent through the gateway. Install
  when the agent lacks it, Update when its copy's version is older than the app's (its line says so; a newer one, as
  the agent may have improved it, is left alone), Installed in muted text otherwise, nothing while it is read, Check
  Again when it could not be read. Install and Update show a spinner until the gateway answers, then the agent's skills
  are read again; a refusal (Hermes scans every skill written) shows under the card, in `destructive`. Then a search field (filtering by name as it is typed) and, at its end, how many
  are on ("31 of 43 on"); then a card of the skills installed for the agent, by name, each with a switch.
  `hermes-agent` stays on (Hermes keeps it): its switch is disabled, its line says so. A search with no match says so
  in the card; no skill installed, the card says that instead, without the search line. Under the card: new conversations with the agent use
  these, the open ones keep theirs; with the agent's Skills tool off, the line says it cannot use them until that tool
  is on. Switches save as the Tools section's do, a refusal shown under the card. All of this is the Installed tab: a
  segmented control above the column, centered, picks Installed or Hub. It is Installed each time the window opens and
  stays as picked while another agent shows.
- **Skills, Hub.** Hermes' skills hub, for the agent shown: the official catalog Nous Research keeps (Hermes' optional
  skills, read at once) and the skills found on the hub's other sources (GitHub, LobeHub, the Hermes Index...),
  searched over the network, which can take seconds. A search field ("Search the hub") and, under it, a muted line: Hermes
  scans each skill before it installs it. With nothing typed: a card, Installed from the Hub, of the skills the agent took
  from it (its name, its identifier in muted text, Remove, `ghost`, at its end, which asks first in the confirmation
  dialog; gone while it has none); Featured, the Hermes Index's picks, when it has some; then the official catalog, a card
  per category in Hermes' order, titled with the category. A row of the hub: the skill's name, its description (muted,
  two lines at most), and for one not official, a muted line of its trust and source ("Community, GitHub"); at its end
  Details (an info icon, `ghost`) and Install (`secondary`, small), or Installed in muted text. Typed: the official
  skills whose name, description, category or tags hold the text show at once in one card, Official (gone with none);
  after a pause of 600 ms, with two letters at least, the hub's other sources are searched, in a card, Other Sources: a
  spinner row while it runs ("Searching the hub's sources"), then the skills found, by the hub's order, without the
  official ones; none, the card says so; a failure says so with Try Again. Sources that did not answer in time are named
  under the card. Install shows a spinner until Hermes is done (it installs in the background, read again every 1.2 s):
  then Installed, the skill joins Installed from the Hub and the Installed tab. A refusal shows under its row, in
  `destructive`: Hermes' reason, or, when its scan blocked the skill, that Hermes' security scan blocked it, Details
  then showing why; Install stays disabled once the scan blocked it. Details opens the app's dialog, large (most of the window, 48 from its top, clear of the window's buttons, 24 from its other edges, up to 800 by 720): the skill's name and description, a muted line of its
  trust, source and identifier; Safety, a card of one row: Check Safety (a shield, `ghost`) runs Hermes' scan without
  installing (a spinner meanwhile), then the verdict (No issue found, `success`; Caution, `warning`; Dangerous,
  `destructive`, each with its icon), whether Hermes will install it and why not, and the findings, up to eight, each
  its severity, its file and line, and what was found; then its SKILL.md as Markdown, muted (a spinner while it is read,
  a line if it fails). Safety and the SKILL.md scroll together, taking the dialog's height, between hairlines across it. Close (`ghost`) and Install (`primary`), or Installed. The
  hub is read as the tab first shows the agent, a skeleton meanwhile, a line and Try Again if it fails.
- **Tools.** The same column as General. As in Skills, a search field and, at its end, how many toolsets are on
  ("17 of 19 on"). Then a card, without a title, of the agent's toolsets as Hermes lists them for it: each row its
  icon (Lucide, by toolset; a wrench for one Talari does not know), its label (without the emoji Hermes puts before
  it) and the tools it holds (muted, wrapping as Settings' details do), then a switch. The last one on cannot be turned off: an empty
  selection would give the agent Hermes' defaults back. Under the card: new conversations with the agent use these, the
  open ones keep theirs, and, at the line's end, Reset to Defaults when the agent has a selection of its own; it asks
  first, in a dialog (Cancel, Reset in `danger`), since the selection is forgotten. The search finds a toolset by its
  label, its id or the tools it holds; with no match, the card says so. A switch saves at once (no Save):
  the switch moves, the gateway is asked, and the agent is read again to show what Hermes kept; changes are written
  one after another. A refusal puts the switches back as Hermes has them and shows under the card, in `destructive`.
  Read from the gateway as the section shows the agent (a spinner meanwhile, a line and Try again if it fails).
  A toolset Hermes offers providers for (web search, the browser, image and video generation, voice, dictation,
  computer use: `/api/tools/toolsets/{name}/config`, read for each toolset as the section shows the agent) has a second
  line under its switch, lined up with its label: the provider it uses (muted), or, while it is on and cannot work, why,
  in `warning` after a circle-alert: Needs a provider, Needs its key, Needs a sign-in or Needs its setup. Image and
  video generation need a provider picked; the others fall back to Hermes' own, so only a picked provider that is not
  ready warns there. At the line's end, Provider… (`ghost`, small) opens the toolset's dialog; a toolset without
  providers has no line.
  The provider dialog (the app's large dialog): the toolset's label as its title, then which service the agent's
  toolset uses and that a pick is saved at once. A scroll, between hairlines, of the providers in Hermes' order, each a
  radio row: a ring (filled `primary` for the one in use), its name, its price (Free, Paid, Subscription) muted after
  it, what it offers (muted, two lines at most), and at its end its state: Ready (a check in `success`), Needs a key,
  Needs a sign-in, Needs its setup (muted). Pressing one saves it at once, a spinner in its ring until the gateway
  answers; a refusal shows under the list. Under the list, for the provider in use: its keys, each a masked field (the
  key's prompt as its label; its help says it is set, or where to get one), and Save Keys (`primary`, small, enabled
  once one is typed): a key saved is never shown back, its field empties and its help says it is set; a provider
  that needs a sign-in says to sign in on the gateway's machine with `hermes tools` (for another agent than the
  default, `hermes -p <agent> tools`; a button copies it); one that needs its
  setup offers Install (a spinner until Hermes is done, its failure under it). Image and video generation then have
  Model: Hermes' catalog for that provider in a select, saved at once. Done (`ghost`) closes it; every change shows on
  the toolset's line at once.
- **MCP Servers.** The same column as General. As in Tools, a search field (by name) and, at its end, how many are on;
  then a card, without a title, of the servers in the agent's config, in its order: each its server icon, its name,
  how it is reached (Local, for stdio, or the transport in capitals, muted) and a switch. None, the card says so (and
  the search line goes, as in Skills and Tools for an agent without any); a
  search with no match, the card says that instead. Under the card, the same line as Tools'; switches save, are refused
  and are read as theirs do.
- **Schedules.** The same column as General: the tasks the agent runs on its own, Hermes' cron jobs (a user also makes
  them by asking the agent in a conversation). A muted line says so and that each run lands in the Inbox, with New
  Schedule (a plus, `secondary`, small) at its end. Then a card of the tasks in Hermes' order, each a row: its name,
  then a muted line, when it runs as Hermes says it ("Every day at 7am", "0 9 * * 1") and what it is doing ("Running
  now", "Paused", "Done") or its next run ("Next: Tomorrow at 7:00 AM", "Today at...", a weekday within the week, else
  the date); a last run that failed adds a line, "Last run failed:" and Hermes' reason's first line. At the row's end a
  switch, on while the task runs on its schedule (off pauses it, on resumes it; disabled for a task that is done), and a
  menu button (an ellipsis) with Run Now, Edit and, after a separator, Remove (destructive), which asks first in the
  confirmation dialog. None, the card says so. Under the card, a muted line suggests asking the agent instead; it is
  replaced by what was just done (a run started: its run is in the Inbox) or a refusal, in `destructive`. New Schedule
  and Edit open the app's dialog: Name (optional, how the task shows in the Inbox), Instructions (three lines high, as
  Description's) and When, free text as Hermes takes it, its help giving examples ("every day at 8am", "weekdays at
  9am", "every 2h", "in 30m", a cron line). Create or Save (`primary`) checks that Instructions and When are written
  (each says so under it), then shows a spinner while the gateway takes it; a schedule Hermes cannot read is refused
  under When with its reason, another refusal under the fields. A task made here delivers its runs to the Inbox. Read
  as the section shows the agent (a skeleton after 400 ms, a line and Try again if it fails) and again whenever Hermes'
  list of tasks moves (a task made in a conversation, a run that ends).
- **Usage.** The same column as General: what the agent's stored conversations spent, as the gateway sums them
  (`/api/analytics/usage`). A segmented control picks the period, 7, 30 or 90 days (30 the first time, the same for every
  agent while the app runs), with "From the conversations stored on the gateway." (muted) at the line's end. Then a card
  of three figures side by side, split by hairlines: Cost (what the providers billed, else Hermes' estimate, then labelled
  Cost (estimated)), Tokens and Conversations, each a muted label, the number (`text-2xl`, semibold) and a muted line
  (model calls, or Nothing billed; in and out; a day on average). Then "Cost per day" (or "Tokens per day" when nothing was billed: a local
  model, a plan): a card with one column a day, oldest on the left, in `primary`, its top corners rounded, 24 wide at
  most, growing from a hairline baseline, the highest day 116 high; a day nothing ran has no column. Above them a muted
  line says the period's average a day; the pointer over a day puts its date, amount and conversations there instead and
  washes its column's slot (`foreground/5`); the first day and Today sit under the baseline (muted). Each column reads
  its day out to screen readers. Then Models and Tools, two cards of rows: a name (a tool's in monospace), its figures
  at the end (muted: tokens and cost; calls and share), and under them a 4 high bar of its share (`primary` on
  `foreground/10`); Tools shows the eight most called, then "And N more." under the card. Read as the section or the
  period shows (a spinner after 400 ms, a line and Try again if it fails), once per agent and period while the app runs;
  a period without conversations says so in a card instead.

| Change | Motion |
|---|---|
| Window opens or closes | The system's own window animation |
| Agent picked | The sidebar row's fill moves to it at once; the detail swaps at once, scrolled to the top, made anew for that agent: a search, an open dialog or a refusal of the previous one does not follow |
| New Agent pressed | The app's dialog opens (scrim fades, the panel rises 8pt from 0.97, `base`); the id under Name follows the typing at once |
| Agent being made | Create keeps its size, a spinner in place of its label, and takes no second press |
| Agent made | The dialog leaves fading, `fast`; the new row is in the tree at once, unfolded, and the detail swaps to its General at once |
| Agent's picture sent | Choose Image shows a spinner until the gateway answers; the disc's picture changes at once, everywhere the agent shows |
| Pointer resting on a color | Its tooltip after half a second, fading in and out, `instant` |
| Agent's color picked | The ring moves to it at once; the disc takes it everywhere the agent shows once the gateway took it, at once; a refusal puts the ring back and shows under the card |
| Agent's name or description saved | The field keeps its text; its help line turns to the check and Saved at once, and back after 2 s, at once; a refusal's line appears under it, color only; the sidebar row and the bar take the new name at once |
| Default model picked | The button's label changes at once; it comes back if the gateway refuses; a costly one opens the dialog first |
| Voice list opened | It grows in from 0.97 and slides 4pt from the button, `fast`; it fades out `instant` |
| Voice picked | The button's label changes at once; it comes back if the gateway refuses, the refusal under the card |
| Reactions or Checkpoints switched | The switch's thumb slides and its track fills, `fast` ease-out; it comes back if the gateway refuses, the refusal under the card |
| Listen pressed | As Read Aloud: a spinner at once, then the square, `fast`, and back to the speaker when it ends |
| Delete Agent pressed | The confirmation dialog opens (scrim fades, the panel rises 8pt from 0.97, `base`) |
| Agent being deleted | Delete Agent keeps its size, a spinner in place of its label, and takes no second press |
| Agent deleted | Its row leaves the tree and the detail swaps to the default agent's General at once; its conversations leave the sidebar at once |
| Section picked | The row's fill moves to it at once; the detail swaps at once |
| Agent unfolded | The chevron turns 90°, `fast`; the rows under it move down, `base`, and its sections fade in, easing in and out, once they have made room (after 120 ms, `slow`): `layoutUnfold` |
| Agent folded | The chevron turns back, `fast`; its sections fade out, `instant`, and the rows under it move up after 80 ms, `base`: `layoutFold` |
| Personality scrolled | Its bar fades in, `instant`, and out, `base`, 1.2 s after the last scroll or hover; the thumb widens under the pointer, `fast` |
| Personality loading | After 400 ms, a spinner in the editor's place, fading in, `base`; the editor takes the text at once |
| Personality edited | Revert and Save turn enabled, `instant` |
| Personality saved | Save shows a spinner until the gateway answers, then both turn disabled, `instant`, and the line turns to the check and Saved, at once, for 2 s; a refusal's line takes `destructive`, color only |
| Personality changed meanwhile | The app's dialog opens (scrim fades, the panel rises 8pt from 0.97, `base`); Keep Theirs puts their text in the editor at once |
| Personality reverted | The confirmation dialog opens, as above; on Revert, the editor takes the gateway's text at once |
| Usage period picked | The segment's fill moves at once; a period not read yet shows the spinner, the others swap at once |
| Pointer over a day of the chart | Its slot's wash and the line above the chart change at once, and go back when it leaves the chart |
| Tools, skills or MCP servers loading | After 400 ms, a skeleton fades in, `base`: the search field's place and a card of six rows (a name's bar, a switch's pill), pulsing; the cards replace it at once |
| Skills, tools or MCP servers searched | The rows narrow down as the text changes, at once |
| Skills tab picked | The segment's fill moves at once; the tab's content swaps at once |
| Hub searched | The official cards narrow down as the text changes, at once; Other Sources' spinner row comes at once after the pause, and its rows replace it at once |
| Hub skill installed | Install shows a spinner before its label until Hermes is done; then Installed at once, and its row joins Installed from the Hub at once; a refusal's line appears under the row, color only |
| Hub skill removed | The confirmation dialog, as above; on Remove, its row shows a spinner in place of Remove until Hermes is done, then leaves at once (it stays with a refusal under the card) |
| Hub skill's details | The app's dialog, as New Agent's; its SKILL.md takes the spinner's place at once |
| Check Safety | A spinner in place of its label until the scan answers; the verdict and its findings replace the row at once |
| Talari Skins installed | Install or Update shows a spinner until the gateway answers, then turns to Installed at once and the skill joins the list at once; a refusal's line appears under the card, color only |
| A skill, tool or MCP server switched | The thumb slides and the track takes its color, `fast`; a refused one slides back, and the line under its card appears, color only |
| Provider… | The app's large dialog, as a hub skill's details |
| A provider picked | Its ring shows a spinner until the gateway answers, then fills, `fast`; the keys and model under the list change at once, and so does the toolset's line; a refusal's line appears under the list, color only |
| Save Keys | A spinner in place of its label until the gateway answers; the fields empty and their help says the key is set, at once; the provider's state changes at once |
| Install (a provider's setup) | A spinner before its label until Hermes is done; then the provider reads Ready at once, or its failure appears under the button, color only |
| Reset to Defaults | The confirmation dialog opens, as above; on Reset, the switches take Hermes' defaults as the gateway answers, `fast`, and the button goes at once |
| Memory loading | As Tools' skeleton |
| Memory entry edited | The app's dialog, as New Agent's; Save keeps its size, a spinner in place of its label; the dialog leaves fading, `fast`, and the row's text changes at once; a refusal's line appears under the field, color only |
| Memory entry removed | The confirmation dialog, as above; on Remove, the row leaves at once (it comes back with a refusal) |
| Forget Everything | The confirmation dialog, as above; on Forget, the cards empty at once and the card of Forget Everything goes |
| Schedules loading | As Tools' skeleton |
| A task paused or resumed | The thumb slides and the track takes its color, `fast`; its line changes at once; a refused one slides back, and the line under the card appears, color only |
| Run Now | The task's line says "Running now" at once until the gateway answers; then the line under the card says the run is in the Inbox, where its row comes in |
| New Schedule or Edit | The app's dialog, as New Agent's; Create or Save keeps its size, a spinner in place of its label; the dialog leaves fading, `fast`, and the task's row comes in or changes at once |
| Task removed | The confirmation dialog, as above; on Remove, the row leaves at once (it comes back with a refusal) |
| Reduced motion | All of the above instant |

