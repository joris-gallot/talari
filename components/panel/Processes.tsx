// Processes: what the conversation's agent runs in the background, read every 2 s while it shows.
import { Scroll, Text, View } from "nsh";
import { type BackgroundProcess, runtimeOf } from "../../gateway/processes";
import {
  conversationProcesses,
  isProcessOpen,
  isStopping,
  processesFailure,
  readProcesses,
  stopFailure,
  stopProcess,
  toggleProcess,
  watchProcesses,
} from "../../store/processes";
import { IconButton, ProcessRow, type ProcessTone } from "../../ui";
import { PanelFailed, PanelHeader, PanelLoading, PanelNote } from "./parts";

// How a process stands, as its row says it.
const processLook = (process: BackgroundProcess): { tone: ProcessTone; status: string } => {
  if (process.running) return { tone: "running", status: process.uptime === null ? "Running" : `Running for ${runtimeOf(process.uptime)}` };
  if (process.stopped || process.exitCode === null) return { tone: "done", status: "Stopped" };
  if (process.exitCode === 0) return { tone: "done", status: "Done" };
  return { tone: "failed", status: `Exited with ${process.exitCode}` };
};

/** Each process the conversation's agent runs in the background: its output, and Stop. */
export function Processes() {
  watchProcesses();
  const read = () => conversationProcesses();
  const processes = (): BackgroundProcess[] => {
    const value = read();
    return value?.state === "ready" ? value.processes : [];
  };
  const running = () => processes().filter((process) => process.running).length;
  return (
    <View class="min-h-0 flex-1">
      <PanelHeader
        title="Processes"
        detail={
          <If when={running()}>
            <Text class="text-xs tabular-nums text-muted-foreground">{`${running()} running`}</Text>
          </If>
        }
      >
        <IconButton icon="refresh-cw" label="Reload" size="sm" onPress={() => void readProcesses()} />
      </PanelHeader>
      <If when={read()?.state === "failed"}>
        <PanelFailed message={processesFailure() ?? "The processes could not be read."} onRetry={() => void readProcesses()} />
      </If>
      <If when={read()?.state === "loading"}>
        <PanelLoading label="Reading the processes" />
      </If>
      <If when={(!read() || read()?.state === "ready") && !processes().length}>
        <PanelNote icon="square-terminal" text="Nothing runs in the background. What the agent starts there shows here, to follow or stop." />
      </If>
      <If when={processes().length}>
        <Scroll class="flex-1" contentClass="gap-0.5 px-1.5 pb-2">
          <Each of={processes()} key={(process) => process.id}>
            {(process) => (
              <ProcessRow
                command={process().command}
                tone={processLook(process()).tone}
                status={processLook(process()).status}
                open={isProcessOpen(process().id)}
                onToggle={() => toggleProcess(process().id)}
                running={process().running}
                onStop={() => void stopProcess(process().id)}
                stopping={isStopping(process().id)}
                output={process().output}
                failure={stopFailure(process().id)}
              />
            )}
          </Each>
        </Scroll>
      </If>
    </View>
  );
}
