// An agent's sign-in to a provider it reaches over OAuth (Codex, Claude, Nous Portal), as Hermes checks it:
// `provider.auth.status` lists them, `provider.auth.changed` says when one expires or comes back, and
// `provider.auth.refresh` checks one again.
import { isRecord, record, records, trimmed } from "./decode";
import { defaultProfileId } from "./profiles";

export type SignInStatus = "healthy" | "stale" | "absent";

export interface SignIn {
  provider: string;
  /** The provider as Hermes names it: "ChatGPT or Codex Subscription". */
  label: string;
  status: SignInStatus;
  /** Why it is stale: `refresh_rejected`, `expired_no_refresh`, `api_rejected_401`, `missing_tokens`, `probe_unreachable`. */
  reason: string | null;
  detail: string | null;
  /** What signs in again, on the gateway's machine. */
  command: string | null;
  /** The profile whose sign-in it is: another one's login may be inherited. */
  owner: string;
}

const statuses: readonly SignInStatus[] = ["healthy", "stale", "absent"];

/** A sign-in from Hermes' payload; `null` if it is not one. */
export function signInOf(raw: unknown): SignIn | null {
  if (!isRecord(raw) || !trimmed(raw.provider) || !statuses.includes(raw.status as SignInStatus)) return null;
  return {
    provider: trimmed(raw.provider),
    label: trimmed(raw.provider_label) || trimmed(raw.provider),
    status: raw.status as SignInStatus,
    reason: trimmed(raw.reason) || null,
    detail: trimmed(raw.detail) || null,
    command: trimmed(raw.cli_command) || null,
    owner: trimmed(raw.profile) || defaultProfileId,
  };
}

/** What `provider.auth.status` lists. */
export const signInsOf = (raw: unknown): SignIn[] => records(record(raw).providers).flatMap((row) => signInOf(row) ?? []);

/** Hermes could not reach the provider to check it: the sign-in may be fine. */
export const unverified = (signIn: SignIn) => signIn.reason === "probe_unreachable";

/** The card's title. */
export const signInTitle = (signIn: SignIn) => (unverified(signIn) ? `Could not check the ${signIn.label} sign-in` : `${signIn.label} sign-in expired`);

/** The line under it: Hermes' own words, else what to do. */
export const signInDetail = (signIn: SignIn) =>
  signIn.detail ?? (unverified(signIn) ? `Hermes could not reach ${signIn.label}. Check again in a moment.` : `Sign in again, then check again.`);
