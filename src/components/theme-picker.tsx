"use client";

import { useState } from "react";
import { THEME_COOKIE, THEMES, type ThemeId } from "@/lib/prefs";

/** Choix du thème : appliqué tout de suite, mémorisé un an. */
export function ThemePicker({ initial }: { initial: ThemeId }) {
  const [theme, setTheme] = useState<ThemeId>(initial);
  const choose = (id: ThemeId) => {
    setTheme(id);
    const root = document.documentElement;
    if (id === "auto") delete root.dataset.theme;
    else root.dataset.theme = id;
    document.cookie = `${THEME_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs text-muted">Thème</legend>
      <div className="flex flex-wrap gap-1">
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => choose(t.id)}
            aria-pressed={theme === t.id}
            className="rounded-md border border-line px-2 py-0.5 text-xs text-muted transition-colors hover:text-ink aria-pressed:border-ink aria-pressed:text-ink"
          >
            {t.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
