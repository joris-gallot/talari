// Hermes' tool search bridge (`tools/deferral.py`): a tool it keeps out of the model's list runs through `tool_call`,
// whose arguments name it. A card shows the tool that ran, not the bridge.
import { isRecord, text } from "./decode";

/** The bridge tool that runs another one. */
export const bridgeTool = "tool_call";

/** A call as its card names it: the tool and its arguments. */
export interface NamedCall {
  name: string;
  args: Record<string, unknown>;
}

/**
 * The tool a `tool_call` runs, read as Hermes reads it (`session_rules/tool_call_entries.py`): `{calls: [{name,
 * arguments}]}` or `{name, arguments}`, either possibly a JSON string, the parameters beside the name standing for
 * missing arguments. A batch (connectors only) names its tools together and keeps the bridge's arguments. Any other
 * call, or one that does not parse, is returned as it is.
 */
export function unbridged(name: string, args: Record<string, unknown>): NamedCall {
  if (name !== bridgeTool) return { name, args };
  const raw = parsed(args.calls ?? (text(args.name) ? args : null));
  const entries = (Array.isArray(raw) ? raw : [raw]).filter(isRecord).filter((entry) => text(entry.name).trim());
  if (!entries.length) return { name, args };
  if (entries.length > 1) return { name: entries.map((entry) => text(entry.name)).join(", "), args };
  const [entry] = entries;
  const inner = parsed(entry.arguments);
  if (isRecord(inner) && Object.keys(inner).length) return { name: text(entry.name), args: inner };
  const { name: _, arguments: __, calls: ___, ...beside } = entry;
  return { name: text(entry.name), args: beside };
}

function parsed(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
