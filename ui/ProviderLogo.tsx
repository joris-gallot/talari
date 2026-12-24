// Model providers' logos (LobeHub Icons, MIT: ui/logos/LICENSE): in their colors, or tinted from the theme when the
// brand's color is black, so they read in light and dark.
import { Image } from "nsh";
import alibaba from "./logos/alibaba.svg";
import arcee from "./logos/arcee.svg";
import azure from "./logos/azure.svg";
import bedrock from "./logos/bedrock.svg";
import claude from "./logos/claude.svg";
import copilot from "./logos/copilot.svg";
import deepseek from "./logos/deepseek.svg";
import gemini from "./logos/gemini.svg";
import huggingface from "./logos/huggingface.svg";
import kilocode from "./logos/kilocode.svg";
import kimi from "./logos/kimi.svg";
import lmstudio from "./logos/lmstudio.svg";
import minimax from "./logos/minimax.svg";
import mistral from "./logos/mistral.svg";
import nous from "./logos/nous.svg";
import nvidia from "./logos/nvidia.svg";
import ollama from "./logos/ollama.svg";
import openai from "./logos/openai.svg";
import opencode from "./logos/opencode.svg";
import openrouter from "./logos/openrouter.svg";
import qwen from "./logos/qwen.svg";
import stepfun from "./logos/stepfun.svg";
import tencent from "./logos/tencent.svg";
import vercel from "./logos/vercel.svg";
import vertex from "./logos/vertex.svg";
import xai from "./logos/xai.svg";
import xiaomi from "./logos/xiaomi.svg";
import zai from "./logos/zai.svg";
import { Icon, type IconSize } from "./Icon";

/** Each logo, and whether it is drawn in one color the theme gives (`mono`) or in its own. */
const logos = {
  alibaba: { src: alibaba, mono: false },
  arcee: { src: arcee, mono: false },
  azure: { src: azure, mono: false },
  bedrock: { src: bedrock, mono: false },
  claude: { src: claude, mono: false },
  copilot: { src: copilot, mono: true },
  deepseek: { src: deepseek, mono: false },
  gemini: { src: gemini, mono: false },
  huggingface: { src: huggingface, mono: false },
  kilocode: { src: kilocode, mono: true },
  kimi: { src: kimi, mono: true },
  lmstudio: { src: lmstudio, mono: true },
  minimax: { src: minimax, mono: false },
  mistral: { src: mistral, mono: false },
  nous: { src: nous, mono: true },
  nvidia: { src: nvidia, mono: false },
  ollama: { src: ollama, mono: true },
  openai: { src: openai, mono: true },
  opencode: { src: opencode, mono: true },
  openrouter: { src: openrouter, mono: true },
  qwen: { src: qwen, mono: false },
  stepfun: { src: stepfun, mono: false },
  tencent: { src: tencent, mono: false },
  vercel: { src: vercel, mono: true },
  vertex: { src: vertex, mono: false },
  xai: { src: xai, mono: true },
  xiaomi: { src: xiaomi, mono: true },
  zai: { src: zai, mono: true },
} as const;

type LogoName = keyof typeof logos;

// Hermes' provider ids (`hermes_cli/auth.py` PROVIDER_REGISTRY, plus the model list's own) and their brand.
const providerLogo: Record<string, LogoName> = {
  "anthropic": "claude",
  "openai": "openai",
  "openai-api": "openai",
  "openai-codex": "openai",
  "openrouter": "openrouter",
  "nous": "nous",
  "xai": "xai",
  "xai-oauth": "xai",
  "qwen-oauth": "qwen",
  "alibaba": "qwen",
  "alibaba-coding-plan": "alibaba",
  "lmstudio": "lmstudio",
  "zai": "zai",
  "kimi-coding": "kimi",
  "kimi-coding-cn": "kimi",
  "stepfun": "stepfun",
  "arcee": "arcee",
  "minimax": "minimax",
  "minimax-oauth": "minimax",
  "minimax-cn": "minimax",
  "deepseek": "deepseek",
  "nvidia": "nvidia",
  "ai-gateway": "vercel",
  "opencode-zen": "opencode",
  "opencode-go": "opencode",
  "kilocode": "kilocode",
  "huggingface": "huggingface",
  "xiaomi": "xiaomi",
  "tencent-tokenhub": "tencent",
  "tencent-tokenplan": "tencent",
  "ollama": "ollama",
  "ollama-cloud": "ollama",
  "bedrock": "bedrock",
  "vertex": "vertex",
  "azure-foundry": "azure",
  "gemini": "gemini",
  "google-gemini-cli": "gemini",
  "copilot": "copilot",
  "copilot-acp": "copilot",
  "mistral": "mistral",
};

const sizeClass: Record<IconSize, string> = { xs: "size-3", sm: "size-3.5", md: "size-4" };

/** A provider's logo by its Hermes id; a provider without one (a custom endpoint) shows a server. Decorative. */
export function ProviderLogo(props: { provider: string; size?: IconSize }) {
  const logo = () => {
    const name = providerLogo[props.provider];
    return name ? logos[name] : null;
  };
  return (
    <If when={logo()} else={<Icon name="server" size={props.size} tone="muted" />}>
      {(found) => (
        <Image
          src={found().src}
          accessibilityElementsHidden
          class={`${sizeClass[props.size ?? "md"]} ${found().mono ? "tint-foreground" : ""}`}
        />
      )}
    </If>
  );
}
