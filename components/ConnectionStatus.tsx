import { View } from "nsh";
import { connectionStatus, reconnectNow } from "../store/connection";
import { openSettings } from "../store/settings";
import { Button, StatusDot } from "../ui";

/**
 * A gateway's connection (Talari's as a whole by default) in a dot and words, with what helps: Retry while offline,
 * Update Token once refused when `offerToken`.
 */
export function ConnectionStatus(props: { gateway?: string; working?: boolean; offerToken?: boolean }) {
  const status = () => {
    const now = props.gateway === undefined ? connectionStatus() : connectionStatus(props.gateway);
    return props.working && now.tone === "ok" ? { ...now, tone: "busy" as const, label: "Working" } : now;
  };
  return (
    <View class="flex-row items-center gap-2">
      <StatusDot tone={status().tone} label={status().label} />
      <If when={status().remedy === "retry"}>
        <Button label="Retry" size="sm" variant="ghost" onPress={() => {
          const gateway = status().gateway;
          if (gateway) reconnectNow(gateway);
        }} />
      </If>
      <If when={props.offerToken && status().remedy === "token"}>
        <Button label="Update Token" size="sm" variant="ghost" onPress={() => openSettings("gateway")} />
      </If>
    </View>
  );
}
