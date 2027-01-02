"use client";

import { useEffect, useState } from "react";

export type ThemePreference = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "ss_wb_dark_v1";
export const THEME_CHANGE_EVENT = "ss-theme-change";

function getPreference(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "1" || stored === "dark") return "dark";
    if (stored === "0" || stored === "light") return "light";
  } catch {
    return "system";
  }
  return "system";
}

function getDark(preference: ThemePreference): boolean {
  if (preference === "dark") return true;
  if (preference === "light") return false;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function syncDocumentTheme(preference: ThemePreference): boolean {
  const dark = getDark(preference);
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.themePreference = preference;
  }
  return dark;
}

export function readStoredTheme(): ThemePreference {
  return getPreference();
}

export function readStoredDarkTheme(): boolean {
  return getDark(getPreference());
}

export function applyTheme(theme: boolean | ThemePreference): void {
  const preference: ThemePreference = typeof theme === "boolean"
    ? theme ? "dark" : "light"
    : theme;
  const dark = syncDocumentTheme(preference);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // The current tab still receives the theme even when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { dark, theme: preference } }));
}

const NEXT_THEME: Record<ThemePreference, ThemePreference> = {
  system: "light",
  light: "dark",
  dark: "system",
};

const THEME_LABEL: Record<ThemePreference, string> = {
  system: "Follow device",
  light: "Light",
  dark: "Dark",
};

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [preference, setPreference] = useState<ThemePreference>("system");

  useEffect(() => {
    const current = getPreference();
    // Hydrate the control from localStorage after the server-safe initial render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreference(current);
    syncDocumentTheme(current);

    const onThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<{ theme?: ThemePreference }>).detail;
      setPreference(detail?.theme ?? getPreference());
    };
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if (getPreference() !== "system") return;
      const dark = syncDocumentTheme("system");
      window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { dark, theme: "system" } }));
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    media.addEventListener("change", onSystemChange);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
      media.removeEventListener("change", onSystemChange);
    };
  }, []);

  const next = NEXT_THEME[preference];
  const icon = preference === "system" ? "◐" : preference === "dark" ? "☾" : "☼";
  return (
    <button
      type="button"
      onClick={() => {
        const nextPreference = NEXT_THEME[preference];
        setPreference(nextPreference);
        applyTheme(nextPreference);
      }}
      aria-label={`Theme: ${THEME_LABEL[preference]}. Activate for ${THEME_LABEL[next]}.`}
      title={`Theme: ${THEME_LABEL[preference]} · activate for ${THEME_LABEL[next]}`}
      className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-2 font-mono text-xs text-ink-muted transition-colors hover:border-ink hover:text-ink ${className}`}
    >
      <span aria-hidden="true">{icon}</span>
      <span className="hidden sm:inline">{preference === "system" ? "Auto" : THEME_LABEL[preference]}</span>
    </button>
  );
}
