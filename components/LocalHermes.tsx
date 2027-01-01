// On This Mac: the Hermes whose Webapp left its session token on this Mac, offered in one press while no gateway kept
// has its address. The connect page and Settings' Gateway page show it.
import { signal } from "nsh";
import { connectLocal, findLocalHermes, localFailure, localHermes, localOrigin } from "../store/connection";
import { Button, SettingsGroup, SettingsRow } from "../ui";

/** `busy`: another connection is under way, which Connect waits for. */
export function LocalHermes(props: { busy?: boolean }) {
  const local = signal<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  void findLocalHermes();
  const connect = async () => {
    if (local().busy || props.busy) return;
    local.set({ busy: true, error: null });
    try {
      await connectLocal();
      local.set({ busy: false, error: null });
    } catch (error) {
      local.set({ busy: false, error: localFailure(error) });
    }
  };
  return (
    <If when={localHermes()}>
      <SettingsGroup title="On This Mac" testID="local-hermes">
        <SettingsRow label="Hermes" detail="Its Webapp's session token is on this Mac: no need to paste it." address={localOrigin} error={local().error}>
          <Button label="Connect" name="Connect to the Hermes on this Mac" size="sm" variant="primary" loading={local().busy} onPress={() => void connect()} />
        </SettingsRow>
      </SettingsGroup>
    </If>
  );
}
