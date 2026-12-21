"use client";

import { useEffect, useState } from "react";

export const THEME_STORAGE_KEY = "ss_wb_dark_v1";
export const THEME_CHANGE_EVENT = "ss-theme-change";

export function readStoredDarkTheme(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function applyTheme(dark: boolean): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, dark ? "1" : "0");
    } catch {
      return;
    }
    window.dispatchEvent(
      new CustomEvent(THEME_CHANGE_EVENT, { detail: { dark } })
    );
  }
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      setDark(readStoredDarkTheme());
    });
    function onThemeChange(e: Event) {
      const custom = e as CustomEvent<{ dark?: boolean }>;
      if (typeof custom.detail?.dark === "boolean") {
        setDark(custom.detail.dark);
      } else {
        setDark(readStoredDarkTheme());
      }
    }
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        const next = !dark;
        setDark(next);
        applyTheme(next);
      }}
      aria-pressed={dark}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-sheet px-2 font-mono text-xs text-ink-muted transition-colors hover:border-ink hover:text-ink ${className}`}
    >
      {dark ? "☀" : "☾"}
    </button>
  );
}
