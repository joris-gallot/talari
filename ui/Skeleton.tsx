// Placeholders for content on its way (DESIGN.md, Foundations, Loading).
import { cleanup, type JSX, signal, View } from "nsh";
import { Spinner } from "./Spinner";

/** How long content may take before its placeholder shows: a quicker answer shows none. */
const patience = 400;

/** Its children, shown once `patience` has passed and fading in, `base`. */
export function Delayed(props: { label: string; children?: JSX.Element; class?: string }) {
  const shown = signal(false);
  const timer = setTimeout(() => shown.set(true), patience);
  cleanup(() => clearTimeout(timer));
  return (
    <View
      accessibilityLabel={props.label}
      class={`transition-opacity duration-240 ease-out motion-reduce:transition-none ${shown() ? "opacity-100" : "opacity-0"} ${props.class ?? ""}`}
    >
      {props.children}
    </View>
  );
}

/** A spinner for content whose shape is unknown (a conversation's history, a personality), after `patience`. */
export function LoadingSpinner(props: { label: string; size?: "sm" | "md" }) {
  return (
    <Delayed label={props.label}>
      <Spinner size={props.size ?? "md"} />
    </Delayed>
  );
}

/** A line of text not there yet: a muted bar about its x-height. */
function Bar(props: { class: string }) {
  return <View class={`h-2.5 rounded-full bg-foreground/10 ${props.class}`} />;
}

const pulse = "animate-pulse motion-reduce:animate-none";

// The titles' lengths, so the rows do not read as a grid.
const titleWidths = ["w-4/5", "w-3/5", "w-2/3", "w-1/2", "w-3/4", "w-2/5", "w-3/5", "w-1/2"];

/** The sidebar's conversations on their way: a date group's label, then rows laid out as `ListItem`'s, `avatars` with a disc. */
export function ListSkeleton(props: { label: string; avatars: boolean }) {
  return (
    <Delayed label={props.label} class="px-2">
      <View class={pulse} accessibilityElementsHidden>
        <View class="px-2.5 pb-2.5 pt-5">
          <Bar class="h-2 w-12" />
        </View>
        {titleWidths.map((width) => (
          <View class="min-h-8 flex-row items-center gap-2 px-2.5 py-1.5">
            <If when={props.avatars}>
              <View class="size-4 rounded-full bg-foreground/10" />
            </If>
            <View class="flex-1">
              <Bar class={width} />
            </View>
          </View>
        ))}
      </View>
    </Delayed>
  );
}

const nameWidths = ["w-1/3", "w-1/4", "w-2/5", "w-1/3", "w-1/5", "w-1/4"];

/** A Settings-like page's switches on their way: the search field's place, then a card of rows, each a name and a switch. */
export function SwitchesSkeleton(props: { label: string }) {
  return (
    <Delayed label={props.label}>
      <View class={`gap-3 ${pulse}`} accessibilityElementsHidden>
        <View class="h-7 rounded-md bg-foreground/5" />
        <View class="rounded-lg border border-border bg-card">
          {nameWidths.map((width, index) => (
            <>
              <If when={index > 0}>
                <View class="ml-3 h-px bg-border" />
              </If>
              <View class="min-h-10 flex-row items-center gap-3 px-3 py-2">
                <View class="flex-1">
                  <Bar class={width} />
                </View>
                <View class="h-5 w-9 rounded-full bg-foreground/10" />
              </View>
            </>
          ))}
        </View>
      </View>
    </Delayed>
  );
}
