// Hermes' notices for the open conversation, above the composer: what it tells the user outside the messages (a
// degraded memory provider, credits running low, a recovery), each with its level's icon, closed with ×.
import { Text, View } from "nsh";
import type { NoticeLevel } from "../gateway/notices";
import { dismissNotice, openNotices } from "../store/notices";
import { Icon, IconButton, type IconName, type IconTone } from "../ui";

const levelIcons: Record<NoticeLevel, { icon: IconName; tone: IconTone }> = {
  info: { icon: "info", tone: "muted" },
  warn: { icon: "circle-alert", tone: "warning" },
  error: { icon: "circle-x", tone: "destructive" },
  success: { icon: "circle-check", tone: "success" },
};

export function Notices() {
  return (
    <Each of={openNotices()} key={(notice) => notice.key}>
      {(notice) => (
        <View testID="hermes-notice" class="flex-row items-start gap-2 rounded-lg border border-input bg-card py-2 pl-3 pr-1.5">
          <Icon name={levelIcons[notice().level].icon} size="sm" tone={levelIcons[notice().level].tone} class="mt-0.5" />
          <View selectable class="flex-1 gap-0.5">
            <Text class="text-sm leading-5 text-card-foreground">{notice().text}</Text>
            <If when={notice().detail}>
              <Text class="text-xs text-muted-foreground">{notice().detail}</Text>
            </If>
          </View>
          <IconButton icon="x" label="Dismiss" size="sm" variant="ghost" onPress={() => dismissNotice(notice().key)} />
        </View>
      )}
    </Each>
  );
}
