// A card that asks the user something in the conversation (an approval, a question, a secret), and the code it quotes.
import { type JSX, Text, View } from "nsh";
import { Icon, type IconName } from "./Icon";

export function RequestCard(props: { icon: IconName; title: string; aside?: JSX.Element; children?: JSX.Element }) {
  return (
    <View class="gap-3 rounded-lg border border-input bg-card p-3">
      <View class="flex-row items-start gap-2">
        <Icon name={props.icon} size="sm" tone="primary" class="mt-0.5" />
        <View selectable class="flex-1">
          <Text role="header" class="text-sm font-medium leading-5 text-card-foreground">
            {props.title}
          </Text>
        </View>
        {props.aside}
      </View>
      {props.children}
    </View>
  );
}

/** Code or a command's output, selectable, on a muted fill (`bubble`: the bubbles' backing, over a busy ground). */
export function CodeBlock(props: { text: string; tone?: "foreground" | "destructive"; fill?: "muted" | "bubble" }) {
  return (
    <View selectable class={`rounded-md px-2.5 py-2 ${props.fill === "bubble" ? "bg-background/85" : "bg-foreground/5"}`}>
      <Text class={`font-mono text-(length:--text-code) leading-5 ${props.tone === "destructive" ? "text-destructive" : "text-foreground"}`}>{props.text}</Text>
    </View>
  );
}
