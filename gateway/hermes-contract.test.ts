// What Talari sends and reads, checked by the compiler against Hermes' own contract at the version tested
// (gateway/hermes-contract.ts, written by scripts/hermes-contract.py). A failure names the methods, or the fields.
import { expect, test } from "nsh/test";
import type { HermesAhead, HermesMethods, HermesPinned } from "./hermes-contract";
import type { RpcMethod, RpcParams, RpcResult } from "./protocol";

type Checked = Exclude<RpcMethod, HermesAhead | "gateway.ping">;

type Bare<T> = Exclude<T, null | undefined>;
type KeysOf<T> = T extends unknown ? keyof T : never;
type FieldOf<T, K> = T extends unknown ? (K extends keyof T ? T[K] : string extends keyof T ? T[string] : never) : never;
type Open<T> = string extends KeysOf<T> ? (unknown extends FieldOf<T, string> ? true : false) : false;
type ReadonlyDeep<T> = T extends readonly (infer E)[] ? readonly ReadonlyDeep<E>[] : T extends object ? { readonly [K in keyof T]: ReadonlyDeep<T[K]> } : T;

/**
 * Where an answer, as Hermes declares it, is not what Talari reads: a field gone, a value of another type, or a
 * `null` Talari's type does not take. Whether a field is there is not compared: pydantic marks a field with a default
 * optional, yet sends it.
 */
type Misread<Ours, Theirs, Path extends string> = unknown extends Ours
  ? never
  : unknown extends Theirs
    ? never
    : (null extends Theirs ? (null extends Ours ? never : `${Path}: null`) : never)
      | (Bare<Ours> extends readonly (infer O)[]
          ? Bare<Theirs> extends readonly (infer T)[]
            ? Misread<O, T, `${Path}[]`>
            : Path
          : Bare<Ours> extends object
            ? Bare<Theirs> extends object
              ? Open<Bare<Theirs>> extends true
                ? never
                : {
                    [K in keyof Bare<Ours> & string]: K extends KeysOf<Bare<Theirs>>
                      ? Misread<Bare<Ours>[K], FieldOf<Bare<Theirs>, K>, `${Path}.${K}`>
                      : string extends KeysOf<Bare<Theirs>>
                        ? Misread<Bare<Ours>[K], FieldOf<Bare<Theirs>, string>, `${Path}.${K}`>
                        : `${Path}.${K}: gone`;
                  }[keyof Bare<Ours> & string]
              : Path
            : Bare<Theirs> extends Bare<Ours>
              ? never
              : Path);

/** Params Talari hands back as Hermes gave them, unread: the upload's receipt `file.attach` stages. */
type Opaque = { "file.attach": "staged_upload" };
type Sent<M extends Checked> = M extends keyof Opaque ? Omit<RpcParams<M>, Opaque[M]> : RpcParams<M>;

/** The params Talari sends under `path` that Hermes does not declare: it refuses a key it does not know. */
type Undeclared<Ours, Theirs, Path extends string> = unknown extends Theirs
  ? never
  : Bare<Ours> extends readonly (infer O)[]
    ? Bare<Theirs> extends readonly (infer T)[]
      ? Undeclared<O, T, `${Path}[]`>
      : never
    : Bare<Ours> extends object
      ? Bare<Theirs> extends object
        ? string extends KeysOf<Bare<Theirs>> | keyof Bare<Ours>
          ? never
          : {
              [K in keyof Bare<Ours> & string]: K extends KeysOf<Bare<Theirs>>
                ? Undeclared<Bare<Ours>[K], FieldOf<Bare<Theirs>, K>, `${Path}.${K}`>
                : `${Path}.${K}`;
            }[keyof Bare<Ours> & string]
        : never
      : never;

/** Methods whose params, as Talari sends them, Hermes would not take: a value of another type, or a key it does not know. */
type RefusedAll = {
  [M in Checked]: (Sent<M> extends ReadonlyDeep<HermesMethods[M]["params"]> ? never : M) | Undeclared<Sent<M>, HermesMethods[M]["params"], M>;
}[Checked];
/**
 * Params of a newer Hermes that an older one refuses without harm. `complete.path.draft`: an unsent conversation's
 * folders, which Hermes v1.1.2 does not list at all.
 */
type Ahead = "complete.path.draft";
type Refused = Exclude<RefusedAll, Ahead>;
/** An exception of `Ahead` the Hermes pinned now takes: to remove. A newer one read ahead (the canary) leaves them. */
type Stale = HermesPinned extends true ? Exclude<Ahead, RefusedAll> : never;
/** Fields of the answers that Talari reads otherwise than Hermes declares them. */
type Misreads = { [M in Checked]: Misread<RpcResult<M>, HermesMethods[M]["result"], M> }[Checked];

type None<T> = [T] extends [never] ? true : T;

test("Talari's requests are those Hermes declares: their params, and the fields it reads of their answers", () => {
  const refused: None<Refused> = true;
  const misreads: None<Misreads> = true;
  const stale: None<Stale> = true;
  expect([refused, misreads, stale]).toEqual([true, true, true]);
});
