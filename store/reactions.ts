// Whether each agent sees the user's reactions and reacts itself, for Agent Settings: its config's
// `display.message_reactions`, read from the gateway and switched there.
import { reactionsChange, reactionsOn } from "../gateway/reactions";
import { configSwitch } from "./config-switch";

export const agentReactions = configSwitch(reactionsOn, reactionsChange, "Reactions");
