// Agent Settings' Usage section: what an agent spent over 7, 30 or 90 days, by day, by model and by tool, as the
// gateway sums its stored conversations.
import { signal, Text, untracked, View } from "nsh";
import { dollars, modelName, tokens } from "../gateway/models";
import { type AgentUsage, chartedMeasure, dayLabel, type UsageDay, type UsagePeriod, usagePeriods } from "../gateway/usage";
import { agentUsage, loadUsage, showUsagePeriod, usagePeriod } from "../store/usage";
import { LoadFailed, LoadingSpinner, Segmented, SettingsDivider, SettingsGroup, SettingsNote, SettingsRow } from "../ui";

const count = new Intl.NumberFormat("en-US");
const periodOptions = usagePeriods.map((days) => ({ value: String(days) as `${UsagePeriod}`, label: `${days} days` }));
const shownTools = 8;

export function AgentUsageSection(props: { name: string }) {
  const read = () => agentUsage(props.name, usagePeriod());
  const load = (again = false) => void loadUsage(untracked(() => props.name), usagePeriod(), again);
  load();
  return (
    <View class="gap-6">
      <View class="flex-row items-center gap-3">
        <Segmented
          label="Period"
          options={periodOptions}
          value={String(usagePeriod()) as `${UsagePeriod}`}
          onChange={(value) => {
            showUsagePeriod(Number(value) as UsagePeriod);
            load();
          }}
          testID="usage-period"
        />
        <View class="flex-1" />
        <SettingsNote>From the conversations stored on the gateway.</SettingsNote>
      </View>
      <If
        when={read()?.state === "ready" ? (read() as { usage: AgentUsage }).usage : null}
        else={
          <If when={read()?.state === "failed"} else={<View class="items-center py-16"><LoadingSpinner label="Loading this agent's usage" /></View>}>
            <View class="py-16">
              <LoadFailed align="center" message="This agent's usage did not load." onRetry={() => load(true)} />
            </View>
          </If>
        }
      >
        {(usage) => (
          <If
            when={usage().conversations > 0}
            else={
              <SettingsGroup>
                <SettingsRow>
                  <SettingsNote>{`This agent had no conversations in the last ${usagePeriod()} days.`}</SettingsNote>
                </SettingsRow>
              </SettingsGroup>
            }
          >
            <Totals usage={usage()} />
            <DailyChart usage={usage()} />
            <Models usage={usage()} />
            <If when={usage().tools.length}>
              <Tools usage={usage()} />
            </If>
          </If>
        )}
      </If>
    </View>
  );
}

function Totals(props: { usage: AgentUsage }) {
  const u = () => props.usage;
  return (
    <SettingsGroup testID="usage-totals">
      <View class="flex-row">
        <Figure label={u().costEstimated ? "Cost (estimated)" : "Cost"} value={dollars(u().cost)} detail={u().cost > 0 ? `${count.format(u().calls)} model calls` : "Nothing billed"} />
        <View class="my-3 w-px bg-border" />
        <Figure label="Tokens" value={tokens(u().input + u().output)} detail={`${tokens(u().input)} in, ${tokens(u().output)} out`} />
        <View class="my-3 w-px bg-border" />
        <Figure label="Conversations" value={count.format(u().conversations)} detail={`${(u().conversations / Math.max(1, u().days.length)).toFixed(1)} a day`} />
      </View>
    </SettingsGroup>
  );
}

function Figure(props: { label: string; value: string; detail: string }) {
  return (
    <View class="min-w-0 flex-1 gap-0.5 px-3 py-3" accessible accessibilityLabel={`${props.label}: ${props.value}, ${props.detail}`}>
      <Text class="text-xs text-muted-foreground">{props.label}</Text>
      <Text class="text-2xl font-semibold text-card-foreground tabular-nums">{props.value}</Text>
      <Text class="text-xs text-muted-foreground tabular-nums" style={{ numberOfLines: 1 }}>
        {props.detail}
      </Text>
    </View>
  );
}

const chartHeight = 120;

/** One column a day, the cost (else the tokens) it took; the day under the pointer says its numbers above them. */
function DailyChart(props: { usage: AgentUsage }) {
  const hovered = signal<UsageDay | null>(null);
  const measure = () => chartedMeasure(props.usage);
  const valueOf = (day: UsageDay) => (measure() === "cost" ? day.cost : day.tokens);
  const amount = (day: UsageDay) => (measure() === "cost" ? dollars(day.cost) : `${tokens(day.tokens)} tokens`);
  const top = () => Math.max(...props.usage.days.map(valueOf), 0);
  const average = () => {
    const total = props.usage.days.reduce((sum, day) => sum + valueOf(day), 0) / Math.max(1, props.usage.days.length);
    return measure() === "cost" ? dollars(total) : `${tokens(total)} tokens`;
  };
  const conversations = (n: number) => `${count.format(n)} ${n === 1 ? "conversation" : "conversations"}`;
  const caption = () => {
    const day = hovered();
    return day ? `${dayLabel(day.day)}: ${amount(day)}, ${conversations(day.conversations)}` : `${average()} a day on average`;
  };
  const days = () => props.usage.days;
  return (
    <SettingsGroup title={measure() === "cost" ? "Cost per day" : "Tokens per day"} testID="usage-daily">
      <View class="gap-2 px-3 pb-2 pt-3">
        <Text class="text-xs text-muted-foreground tabular-nums">{caption()}</Text>
        <View class="flex-row items-end" style={{ height: chartHeight }} onMouseLeave={() => hovered.set(null)}>
          <Each of={days()} key="index">
            {(day) => (
              <View
                class={`h-full flex-1 items-center justify-end rounded-sm px-px ${hovered()?.day === day().day ? "bg-foreground/5" : ""}`}
                onMouseEnter={() => hovered.set(day())}
                accessible
                accessibilityLabel={`${dayLabel(day().day)}: ${amount(day())}, ${conversations(day().conversations)}`}
              >
                <View
                  class="w-full max-w-6 rounded-t-sm bg-primary"
                  style={{ height: top() > 0 && valueOf(day()) > 0 ? Math.max(2, (valueOf(day()) / top()) * (chartHeight - 4)) : 0 }}
                />
              </View>
            )}
          </Each>
        </View>
        <View class="h-px bg-border" />
        <View class="flex-row justify-between">
          <Text class="text-xs text-muted-foreground">{dayLabel(days()[0]?.day ?? "")}</Text>
          <Text class="text-xs text-muted-foreground">Today</Text>
        </View>
      </View>
    </SettingsGroup>
  );
}

/** A row of a ranking: a name, its numbers, and a thin bar of its share. */
function ShareRow(props: { name: string; figures: string; share: number; mono?: boolean }) {
  return (
    <View class="gap-1.5 px-3 py-2.5" accessible accessibilityLabel={`${props.name}: ${props.figures}`}>
      <View class="flex-row items-center gap-3">
        <Text class={`min-w-0 flex-1 text-sm text-card-foreground ${props.mono ? "font-mono" : ""}`} style={{ numberOfLines: 1 }}>
          {props.name}
        </Text>
        <Text class="text-xs text-muted-foreground tabular-nums">{props.figures}</Text>
      </View>
      <View class="h-1 overflow-hidden rounded-full bg-foreground/10">
        <View class="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, props.share * 100))}%` }} />
      </View>
    </View>
  );
}

function Models(props: { usage: AgentUsage }) {
  const total = () => props.usage.models.reduce((sum, model) => sum + model.tokens, 0);
  return (
    <SettingsGroup title="Models" testID="usage-models">
      <Each of={props.usage.models} key={(model) => model.model}>
        {(model, index) => (
          <>
            <If when={index() > 0}>
              <SettingsDivider />
            </If>
            <ShareRow
              name={modelName(model().model)}
              figures={`${tokens(model().tokens)} tokens${model().cost > 0 ? `, ${dollars(model().cost)}` : ""}`}
              share={total() ? model().tokens / total() : 0}
            />
          </>
        )}
      </Each>
    </SettingsGroup>
  );
}

function Tools(props: { usage: AgentUsage }) {
  const top = () => props.usage.tools.slice(0, shownTools);
  const rest = () => props.usage.tools.length - top().length;
  return (
    <SettingsGroup
      title="Tools"
      testID="usage-tools"
      footnote={rest() > 0 ? <SettingsNote>{`And ${count.format(rest())} more.`}</SettingsNote> : undefined}
    >
      <Each of={top()} key={(tool) => tool.name}>
        {(tool, index) => (
          <>
            <If when={index() > 0}>
              <SettingsDivider />
            </If>
            <ShareRow
              name={tool().name}
              mono
              figures={`${count.format(tool().count)} ${tool().count === 1 ? "call" : "calls"}, ${Math.round(tool().share * 100)}%`}
              share={tool().share}
            />
          </>
        )}
      </Each>
    </SettingsGroup>
  );
}
