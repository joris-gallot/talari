// What the reader does in the open conversation's rows, kept by item id as List cells are reused: the disclosures and
// "Worked for" lines opened, a reply's passage offered to quote, and a question's answer being written.
import { type Bounds, signal } from "nsh";
import type { ChatItem } from "../gateway/transcript";
import type { TextSelection } from "../ui";
import { quoteIntoDraft } from "./composer";
import { onGatewayForgotten } from "./connection";
import { keyed } from "./keyed";

const opened = keyed<boolean>();

/** Whether the reader opened the disclosure or the "Worked for" line with this id (tracked where it is read). */
export const isOpen = (id: string) => !!opened.get(id);
export const setOpen = (id: string, open: boolean) => opened.put(id, open);

// The tasks each schedule card keeps, by prompt, once the user unticked one: absent, every one.
const keptJobs = keyed<number[]>();

/** The tasks of a schedule card an allow keeps, in the card's order (tracked where it is read). */
export function approvalKeeps(item: Extract<ChatItem, { kind: "approval" }>): number[] {
  const all = (item.jobs ?? []).map((job) => job.index);
  const kept = keptJobs.get(item.promptId);
  return kept ? all.filter((index) => kept.includes(index)) : all;
}

/** Keeps or leaves out one task of a schedule card. */
export function toggleApprovalJob(item: Extract<ChatItem, { kind: "approval" }>, index: number) {
  const kept = approvalKeeps(item);
  keptJobs.put(item.promptId, kept.includes(index) ? kept.filter((i) => i !== index) : [...kept, index]);
}

// What is selected in a reply, by the reply's id: one selection at a time in the window.
let selected: { id: string; text: string; clear: () => void } | null = null;
// The passage the Quote button offers, kept as it was when a press on the button clears the selection.
const offer = signal<{ text: string; anchor: Bounds } | null>(null);

/** The selected passage the Quote button offers, where it stands in the window (tracked where it is read). */
export const quoteOffer = () => offer();

/** Takes the Quote button away (a press elsewhere, a scroll, another conversation). */
export const dropQuoteOffer = () => offer.set(null);

/** Quotes the offered passage in the composer. */
export function quoteOffered() {
  const passage = offer()?.text;
  offer.set(null);
  if (!passage) return;
  selected?.clear();
  quoteIntoDraft(passage);
}

/** What the reader selected in the reply `id`: offered to quote once the selection settles. */
export function selectIn(id: string, selection: TextSelection) {
  selected = selection.text ? { id, text: selection.text, clear: selection.clear } : null;
  const ready = selection.settled && selection.anchor && selection.text.trim();
  offer.set(ready ? { text: selection.text, anchor: selection.anchor! } : null);
}

/** Quote in a reply's right-click menu: what is selected in it, else all of it. */
export function quoteReply(item: { id: string; text: string }) {
  offer.set(null);
  const mine = selected?.id === item.id ? selected : null;
  mine?.clear();
  quoteIntoDraft(mine ? mine.text : item.text);
}

/** A question's answer as it is being written: the rows picked and the text typed. */
export type ClarifyDraft = { picked: string[]; typed: string };

// Kept if a sent answer comes back.
const drafts = keyed<ClarifyDraft>();
const noDraft: ClarifyDraft = { picked: [], typed: "" };

/** The answer being written to the question with this item id (tracked where it is read). */
export const clarifyDraft = (id: string) => drafts.get(id) ?? noDraft;
export const changeClarifyDraft = (id: string, change: Partial<ClarifyDraft>) => drafts.put(id, { ...(drafts.get(id) ?? noDraft), ...change });

onGatewayForgotten(() => {
  opened.clear();
  keptJobs.clear();
  drafts.clear();
  selected = null;
  offer.set(null);
});
