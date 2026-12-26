import { View } from "nsh";
import { connectionStatus, reconnectNow } from "../store/connection";
import { openSettings } from "../store/settings";
import { Button, StatusDot } from "../ui";

/** The connection's dot and words, with what helps: Retry while offline, Update Token once refused when `offerToken`. */
export function ConnectionStatus(props: { working?: boolean; offerToken?: boolean }) {
  const status = () => {
    const now = connectionStatus();
    return props.working && now.tone === "ok" ? { ...now, tone: "busy" as const, label: "Working" } : now;
  };
  return (
    <View class="flex-row items-center gap-2">
      <StatusDot tone={status().tone} label={status().label} />
      <If when={status().remedy === "retry"}>
        <Button label="Retry" size="sm" variant="ghost" onPress={reconnectNow} />
      </If>
      <If when={props.offerToken && status().remedy === "token"}>
        <Button label="Update Token" size="sm" variant="ghost" onPress={() => openSettings("gateway")} />
      </If>
    </View>
  );
}
