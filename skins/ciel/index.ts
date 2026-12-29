// Ciel: a painted sky drawn as dots, from morning to night, fading into the palette's background under the clouds.
import day from "./day.webp";
import evening from "./evening.webp";
import night from "./night.webp";
import { shipped } from "../shipped";

export const ciel = shipped(
  {
    format: "talari-skin/1",
    id: "ciel",
    name: "Ciel",
    author: "Talari",
    description: "A painted sky drawn in dots, from morning to night",
    palette: {
      light: { background: "#fce2d5", foreground: "#3a2430", primary: "#d3556f", "muted-foreground": "#7a5a62" },
      dark: { background: "#2a1f2e", foreground: "#f7e8e4", primary: "#ff9aa6", "muted-foreground": "#b9a3ab" },
    },
    background: { kind: "image", src: "assets/day.webp", color: "#4a78b8", halftone: true, fade: [0.3, 0.88], veil: 0.05 },
    variants: [
      {
        when: { day: "evening" },
        palette: {
          light: { background: "#fde0bf", foreground: "#3b2216", primary: "#d2561f", "muted-foreground": "#7d5a45" },
          dark: { background: "#33202a", foreground: "#fbe9d8", primary: "#ffa257", "muted-foreground": "#c4a594" },
        },
        background: { src: "assets/evening.webp", color: "#5a3868" },
      },
      {
        when: { day: "night" },
        palette: {
          light: { background: "#dde5f2", foreground: "#16223b", primary: "#c2603f", "muted-foreground": "#55647f" },
          dark: { background: "#1b2c4a", foreground: "#e6ecf7", primary: "#f3b08a", "muted-foreground": "#9fb0cc" },
        },
        background: { src: "assets/night.webp", color: "#0a1734" },
      },
    ],
  },
  { "day.webp": day, "evening.webp": evening, "night.webp": night },
);
