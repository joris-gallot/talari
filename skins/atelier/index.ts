// Atelier: a pixel art room, its window on the sky of the hour; someone at the desk who reads, types, waits or
// despairs with the agent, and a cat asleep on the shelf.
import day from "./day.webp";
import evening from "./evening.webp";
import night from "./night.webp";
import reading from "./reading.webp";
import cat from "./cat.webp";
import typing from "./typing.webp";
import waiting from "./waiting.webp";
import stuck from "./stuck.webp";
import { shipped } from "../shipped";

export const atelier = shipped(
  {
    format: "talari-skin/1",
    id: "atelier",
    name: "Atelier",
    author: "Talari",
    description: "A pixel art room, its window on the sky of the hour",
    palette: {
      light: {
        background: "#f6ecd0",
        foreground: "#33230f",
        primary: "#9a5a1f",
        "muted-foreground": "#6b563a",
        destructive: "#b3402a",
        success: "#4f7a32",
        warning: "#b8741a",
      },
      dark: {
        background: "#130e08",
        foreground: "#fbf5e6",
        primary: "#f0b252",
        "muted-foreground": "#d9cdb6",
        destructive: "#e0705a",
        success: "#8fbf6a",
        warning: "#f2b04a",
      },
    },
    background: {
      kind: "image",
      src: "assets/day.webp",
      color: "#e9cc93",
      veil: 0.5,
      sprites: [
        { src: "assets/reading.webp", at: [0.885, 0.9], size: 0.38, pixelated: true },
        { src: "assets/cat.webp", at: [0.875, 0.085], size: 0.065, motion: "breathe", pixelated: true },
      ],
    },
    variants: [
      {
        when: { day: "evening" },
        background: { src: "assets/evening.webp", color: "#de8d3b" },
        palette: {
          light: { background: "#f8e4c2", foreground: "#38200e", primary: "#a24e14", "muted-foreground": "#664a2e" },
          dark: { background: "#1e120a", foreground: "#f9edd9", primary: "#f4a04a", "muted-foreground": "#d0bda0" },
        },
      },
      {
        when: { day: "night" },
        background: { src: "assets/night.webp", color: "#2f2737" },
        palette: {
          light: { background: "#f3eff8", foreground: "#1f1830", primary: "#5b3fa0", "muted-foreground": "#483f5c" },
          dark: { background: "#0f0d1b", foreground: "#efe9f5", primary: "#f2b04a", "muted-foreground": "#b5adc8" },
        },
      },
      { when: { day: "morning", appearance: "dark" }, background: { veil: 0.6 } },
      { when: { day: "day", appearance: "dark" }, background: { veil: 0.6 } },
      { when: { day: "evening", appearance: "dark" }, background: { veil: 0.55 } },
      { when: { day: "night", appearance: "light" }, background: { veil: 0.6 } },
      {
        when: { activity: "working" },
        background: {
          sprites: [
            { src: "assets/typing.webp", at: [0.885, 0.9], size: 0.38, pixelated: true },
            { src: "assets/cat.webp", at: [0.875, 0.085], size: 0.065, motion: "breathe", pixelated: true },
          ],
        },
      },
      {
        when: { activity: "waiting" },
        background: {
          sprites: [
            { src: "assets/waiting.webp", at: [0.885, 0.9], size: 0.38, pixelated: true },
            { src: "assets/cat.webp", at: [0.875, 0.085], size: 0.065, motion: "breathe", pixelated: true },
          ],
        },
      },
      {
        when: { activity: "failed" },
        background: {
          sprites: [
            { src: "assets/stuck.webp", at: [0.885, 0.9], size: 0.38, pixelated: true },
            { src: "assets/cat.webp", at: [0.875, 0.085], size: 0.065, motion: "breathe", pixelated: true },
          ],
        },
      },
    ],
  },
  { "day.webp": day, "evening.webp": evening, "night.webp": night, "reading.webp": reading, "cat.webp": cat, "typing.webp": typing, "waiting.webp": waiting, "stuck.webp": stuck },
);
