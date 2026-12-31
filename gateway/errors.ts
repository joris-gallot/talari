// A gateway's refusal, over the socket (a JSON-RPC error) or over HTTP (a REST route's status and detail).

export class GatewayError extends Error {
  constructor(
    message: string,
    /** The JSON-RPC error's code, the HTTP status, or why the socket ended (`unauthorized`, `timeout`, `closed`...). */
    readonly code: number | string,
    /**
     * Why the gateway refused, when it said: a JSON-RPC error's `data.reason` (`stale_generation`...) or a REST route's
     * `detail` (`session_busy`, or a sentence such as "Cannot delete the default profile").
     */
    readonly reason: string | null = null,
    /** The refusal's details (a fenced write's fresh `revision` and `execution_generation`). */
    readonly data: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

/** An answer that came without what the request or route promised. */
export const malformed = (message: string) => new GatewayError(message, 200, "malformed");

/** Why the gateway refused `error` (its `reason`), `null` for any other failure. */
export const refusalOf = (error: unknown): string | null => (error instanceof GatewayError ? error.reason : null);

/** What `error` says, or `fallback` when it says nothing (not an `Error`, or an empty message). */
export const messageOf = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

/** A refusal's first line, without the "Use:" that leads into the forms Hermes lists after it. */
export function refusalLine(message: string): string {
  return message.split("\n")[0]!.replace(/\s*Use:$/, "").trim();
}

// A code (`session_busy`), or a bare status, is not something the user can read.
const unreadable = (text: string) => /^[\w.:-]+$/.test(text.trim()) || /^HTTP \d+$/.test(text.trim());

// What an `invalid_params` refusal says of its field ("limit is 10 images per message"), as a sentence.
function detailOf(error: unknown): string | null {
  const detail = error instanceof GatewayError ? error.data?.detail : null;
  return typeof detail === "string" && detail.trim() ? detail.charAt(0).toUpperCase() + detail.slice(1) : null;
}

/** A refusal as the user reads it: the gateway's sentence (its reason, its detail, else its message) on one line, else `fallback`. */
export function refusalText(error: unknown, fallback: string): string {
  const said = [refusalOf(error), detailOf(error), error instanceof Error ? error.message : null].find((text) => !!text?.trim() && !unreadable(text));
  return said ? refusalLine(said) : fallback;
}

// Names keep their capital inside a sentence.
const named = /^(Hermes|Talari)\b/;

/**
 * Why `error` happened, as the clause after a colon ("The voice was not changed: <clause>."): what `known` says of its
 * reason, else the gateway's sentence, else `fallback`; lowercase first and without its final period.
 */
export function refusalClause(error: unknown, fallback: string, known: Partial<Record<string, string>> = {}): string {
  const reason = refusalOf(error);
  const said = (reason && known[reason]) || refusalText(error, fallback);
  const lowered = /^[A-Z][a-z]/.test(said) && !named.test(said) ? said.charAt(0).toLowerCase() + said.slice(1) : said;
  return lowered.replace(/\.$/, "");
}

/** The code of a gateway's refusal (`unauthorized`, 404, 5062...), `null` for any other failure. */
export const codeOf = (error: unknown): number | string | null => (error instanceof GatewayError ? error.code : null);
