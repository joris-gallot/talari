# TODO

Ideas for later. Remove a line once it is done.

- Voice conversation: dictate, send, hear the reply, then dictate again, hands free
- macOS Services: send the selected text to an agent
- A `.talari-skin` opened by a double-click: `fileTypes` in nsh.json and `Application.on("openFiles")`, but an opened file grants no `fs` read, so it needs a read grant beyond `${dataDir}` (the user's folders): decide if that is worth it
- `npx talari`: the web build served by a local Node server that proxies the user's gateway (the Webapp admits only its own origin) and keeps its token, behind a launch key, Host and Origin checks; `web/` for it and `host.js`, `demo/` unchanged
- A message typed during a turn sent as a queued `prompt.submit` then `prompt.steer_queued`, both safe to send again, instead of `session.steer`, so a dropped socket no longer leaves it "may have read it" (not for one with attachments)

## Waiting on Hermes

In its canaries, not in a stable release after v1.1.2 yet: each once `dev/hermes/compose.yml` pins a release that has it.

- `reasoning.started`: show Thinking as the model opens a thinking block, instead of Working until its text comes
- `turn.finishing`: say the reply is done while Hermes finishes the turn (hooks, saving), until `message.complete`
- `offered_toolsets` with a toolset switched in Agent Settings, when `profiles.describe` says `takes_offered_toolsets`, so a plugin's toolset the list never showed is not turned off
- `runtime_footer` of `message.complete`: the reply's footer line (`display.runtime_footer`) under it
- `wait_notice` of the resume snapshot, so a conversation reopened during a wait on the model says it
- An approval's own `title` (a consent asked that is not a shell command: an MCP elicitation, a card to fill), and the card of `approval_kind: "spend"`
- `edit_changes` of an approval: each file a multi-file edit changes, in its card's diff
- An Inbox run that failed (`failed`) marked so in the sidebar, and a run archived out of the Inbox, with Undo
- `oneshot` out of rest.ts's `exclude_sources`: Hermes hides one-shot runs itself, but keeps the pinned and continued ones Talari's filter hides
- `segments` of a slash command's answer: its output as styled runs, drawn instead of plain text
- The read mark at each reply seen (store/activity.ts) once the release fixes NousResearch/hermes-agent#181456 and the guarded pick scenario passes with it
- `session.updated` out of `AuthorityEvent` (gateway/events.ts) once a release declares its payload, NousResearch/hermes-agent#181147

Waiting on an issue:

- The risky tool output badge (`tool.output_risk`) once the gateway forwards it to `/api/ws`, NousResearch/hermes-agent#180096
- Talari's surfaces (panes, file preview, theme mode) declared in `client.capabilities` once Hermes takes it, so its other Desktop tools stop telling the model they showed, NousResearch/hermes-agent#181463
