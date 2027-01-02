import type { CanvasBackground } from "@/types/whiteboard";

export const CANVAS_BACKGROUNDS: { id: CanvasBackground; name: string; color: string }[] = [
  { id: "paper", name: "Drafting paper", color: "#FCFBF8" },
  { id: "white", name: "White", color: "#FFFFFF" },
  { id: "mist", name: "Mist", color: "#EEF1F5" },
  { id: "blueprint", name: "Blueprint", color: "#EAF2FB" },
  { id: "sand", name: "Sand", color: "#F8EFD9" },
  { id: "rose", name: "Rose", color: "#F9ECEA" },
];

export function isCanvasBackground(value: unknown): value is CanvasBackground {
  return CANVAS_BACKGROUNDS.some((background) => background.id === value);
}

export function getCanvasBackgroundColor(
  background: CanvasBackground,
  darkMode: boolean
): string {
  if (darkMode && background === "paper") return "#141413";
  if (darkMode) {
    const darkColors: Record<Exclude<CanvasBackground, "paper">, string> = {
      white: "#242422",
      mist: "#25272A",
      blueprint: "#1B2632",
      sand: "#2D281D",
      rose: "#2B2020",
    };
    return darkColors[background as Exclude<CanvasBackground, "paper">];
  }
  return CANVAS_BACKGROUNDS.find((item) => item.id === background)?.color ?? "#FCFBF8";
}
