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

/** Why the gateway refused `error` (its `reason`), `null` for any other failure. */
export const refusalOf = (error: unknown): string | null => (error instanceof GatewayError ? error.reason : null);

/** What `error` says, or `fallback` when it says nothing (not an `Error`, or an empty message). */
export const messageOf = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

/** The code of a gateway's refusal (`unauthorized`, 404, 5062...), `null` for any other failure. */
export const codeOf = (error: unknown): number | string | null => (error instanceof GatewayError ? error.code : null);
