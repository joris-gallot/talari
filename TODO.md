# TODO

Ideas for later. Remove a line once it is done.

- Voice conversation: dictate, send, hear the reply, then dictate again, hands free
- macOS Services: send the selected text to an agent
- `npx talari`: the web build served by a local Node server that proxies the user's gateway (the Webapp admits only its own origin) and keeps its token, behind a launch key, Host and Origin checks; `web/` for it and `host.js`, `demo/` unchanged
- A message typed during a turn sent as a queued `prompt.submit` then `prompt.steer_queued`, both safe to send again, instead of `session.steer`, so a dropped socket no longer leaves it "may have read it" (not for one with attachments)
- Read `wait_notice` from the resume snapshot, so a conversation reopened during a wait on the model says it, once a Hermes release sends it (canaries after v1.1.2 do)
