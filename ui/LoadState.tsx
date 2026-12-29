import { type JSX, View } from "nsh";
import { LoadFailed } from "./LoadFailed";
import { LoadingSpinner, SwitchesSkeleton } from "./Skeleton";

/**
 * A section read from the gateway: its rows' skeleton (or a spinner) while it loads, what did not load with Try again,
 * then `children` once it is there. `state` is `null` before the read starts, and shows as loading.
 */
export function LoadState(props: {
  state: "loading" | "ready" | "failed" | null | undefined;
  /** Read by assistive technologies while it loads ("Loading this agent's memory"). */
  loading: string;
  /** What did not load, as a sentence. */
  failed: string;
  onRetry: () => void;
  placeholder?: "switches" | "spinner";
  children?: JSX.Element;
}) {
  return (
    <If
      when={props.state === "ready"}
      else={
        <If
          when={props.state === "failed"}
          else={
            props.placeholder === "spinner" ? (
              <View class="items-center py-16">
                <LoadingSpinner label={props.loading} />
              </View>
            ) : (
              <SwitchesSkeleton label={props.loading} />
            )
          }
        >
          <View class="py-16">
            <LoadFailed align="center" message={props.failed} onRetry={props.onRetry} />
          </View>
        </If>
      }
    >
      {props.children}
    </If>
  );
}
