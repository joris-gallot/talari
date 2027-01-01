// What Hermes says of a long wait on the model during a turn, on its live status line (`thinking.delta`): the
// provider silent for a minute, a local model loading or reading the prompt, the network gone. The same line
// otherwise carries its spinner's words, which say nothing.

// Hermes Desktop's filter (store/provider-wait.ts): the lines that explain a wait.
const explained =
  /^(?:\u23f3|\u26a0\ufe0f?|\u21bb|\u2699\ufe0f?|\u{1f310})\s*(?:(?:still\s+)?waiting on|waiting for network|loading|processing prompt|no (?:output|response)|model returned|rate limited|provider (?:overloaded|temporarily unavailable))/iu;

/**
 * The wait a status line explains, as the turn's working line says it: without its symbol, the watchdog's countdown
 * or a terminal's hint, a colon for its dash. `null` for a line that explains none, or an empty one (the wait is over).
 */
export function waitLine(text: string): string | null {
  const line = text.trim();
  if (!explained.test(line)) return null;
  let said = line
    .replace(/^\S+\s*/u, "")
    .replace(/\s*\(auto-reconnect:[^)]*\)\s*$/i, "")
    .replace(/\s+\u2014\s+/g, ": ");
  // A network wait's hint after its first sentence is written for a terminal.
  if (/^waiting for network/i.test(said)) said = said.replace(/^(.*?\.)\s.*$/s, "$1");
  return said ? said[0].toUpperCase() + said.slice(1) : null;
}
