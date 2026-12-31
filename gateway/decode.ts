// Reading what the gateway sends: each value checked for the shape it should have, else a neutral one.

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** An object's fields, else none. */
export const record = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

/** An object's fields, else `null`. */
export const recordOrNull = (value: unknown): Record<string, unknown> | null => (isRecord(value) ? value : null);

/** The objects of a list, else none. */
export const records = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isRecord) : []);

/** A string without its outer spaces, else `null` when nothing is left. */
export const nonEmpty = (value: unknown): string | null => trimmed(value) || null;

/** A string as sent, else `""`. */
export const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A string without its outer spaces, else `""`. */
export const trimmed = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The strings of a list, else none. */
export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

/** A finite number, else `null`. */
export const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** A whole number, else `null`. */
export const integer = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) ? value : null);

// A field read as its type, else `undefined`: left out, as an optional field the gateway did not send.

/** A string as sent, else `undefined`. */
export const optionalText = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** A string as sent or `null`, else `undefined`. */
export const nullableText = (value: unknown): string | null | undefined => (value === null ? null : optionalText(value));

/** A boolean, else `undefined`. */
export const optionalBoolean = (value: unknown): boolean | undefined => (typeof value === "boolean" ? value : undefined);

/** A boolean or `null`, else `undefined`. */
export const nullableBoolean = (value: unknown): boolean | null | undefined => (value === null ? null : optionalBoolean(value));

/** A finite number, else `undefined`. */
export const optionalNumber = (value: unknown): number | undefined => finite(value) ?? undefined;

/** A finite number or `null`, else `undefined`. */
export const nullableNumber = (value: unknown): number | null | undefined => (value === null ? null : optionalNumber(value));

/** A whole number, else `undefined`. */
export const optionalInteger = (value: unknown): number | undefined => integer(value) ?? undefined;

/** The strings of a list, else `undefined` when it is not one. */
export const optionalStrings = (value: unknown): string[] | undefined => (Array.isArray(value) ? strings(value) : undefined);

/** The fields of an object whose values are strings, else `undefined` when it is not one. */
export function optionalStringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

/**
 * `value` with the fields left `undefined` taken out, at every depth: a field the gateway did not send stays absent, and
 * a spread of it over a value kept does not erase one.
 */
export function compact<T>(value: T): T {
  if (Array.isArray(value)) return value.map(compact) as T;
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, field]) => (field === undefined ? [] : [[key, compact(field)]]))) as T;
}
