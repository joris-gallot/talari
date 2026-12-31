// What the request log keeps of a request to the gateway: what it was and how long it took, never what it said, so it
// can be turned on against the user's own gateway.

/** One request, socket or HTTP, as it ended. */
export interface RequestRecord {
  via: "socket" | "http";
  /** The socket's method (`session.resume`), or the HTTP verb and route without its query (`GET /api/sessions`). */
  method: string;
  /** The profile it named, `null` when none. */
  profile: string | null;
  /** The request's size, in bytes as sent (its frame, or its body). */
  bytes: number;
  /** The answer's size, `null` when none came. */
  answerBytes: number | null;
  /** How long its frame took to leave (socket only: the time spent behind larger ones), `null` when unknown. */
  writtenMs: number | null;
  /** How long until the answer, or the failure. */
  ms: number;
  /** `ok`, or the code it failed with (a gateway's error code, an HTTP status, `timeout`, `closed`...). */
  outcome: string;
  /** The requests still waiting on an answer as it was sent, on the same socket. */
  waiting: number;
}

/** A route as the log keeps it: its query left out (a search's words). */
export function loggedRoute(path: string): string {
  const query = path.indexOf("?");
  return query < 0 ? path : path.slice(0, query);
}

/** A record's line in `logs/requests.jsonl`, stamped with when it ended. */
export function requestLine(record: RequestRecord, at: Date): string {
  return JSON.stringify({ at: at.toISOString(), ...record });
}
