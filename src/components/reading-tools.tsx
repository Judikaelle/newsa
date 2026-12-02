"use client";

import { useState } from "react";
import { SCALE_COOKIE, SCALES } from "@/lib/prefs";

/** Taille du texte (mémorisée) et copie d'un passage avec ses liens sources. */
export function ReadingTools({ initialScale, title }: { initialScale: number; title: string }) {
  const [scale, setScale] = useState(initialScale);
  const [copied, setCopied] = useState<"ok" | "vide" | null>(null);

  const setTo = (next: number) => {
    setScale(next);
    document.documentElement.style.setProperty("--brief-scale", String(next));
    document.cookie = `${SCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  };
  const step = (dir: 1 | -1) => {
    const i = SCALES.indexOf(scale as (typeof SCALES)[number]);
    const next = SCALES[Math.min(SCALES.length - 1, Math.max(0, (i < 0 ? 1 : i) + dir))];
    if (next !== undefined) setTo(next);
  };

  const copySelection = async () => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (!sel || !text) {
      setCopied("vide");
      setTimeout(() => setCopied(null), 2500);
      return;
    }
    const holder = document.createElement("div");
    for (let i = 0; i < sel.rangeCount; i++) holder.appendChild(sel.getRangeAt(i).cloneContents());
    const links = [...new Set([...holder.querySelectorAll("a[href^='http']")].map((a) => (a as HTMLAnchorElement).href))];
    const out = [`« ${text} »`, links.length ? `Sources : ${links.join(" ; ")}` : "", `— Newsa, ${title}`].filter(Boolean).join("\n");
    await navigator.clipboard.writeText(out);
    setCopied("ok");
    setTimeout(() => setCopied(null), 2500);
  };

  const btn = "rounded-md border border-line px-2 py-0.5 text-sm text-muted hover:text-ink disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted">Texte</span>
      <button type="button" className={btn} onClick={() => step(-1)} disabled={scale <= SCALES[0]} aria-label="Réduire le texte">
        A−
      </button>
      <button type="button" className={btn} onClick={() => step(1)} disabled={scale >= SCALES[SCALES.length - 1]!} aria-label="Agrandir le texte">
        A+
      </button>
      <button type="button" className={btn} onClick={copySelection} title="Sélectionne un passage du brief, puis copie-le avec ses liens">
        {copied === "ok" ? "Copié ✓" : copied === "vide" ? "Sélectionne d'abord un passage" : "Copier la sélection"}
      </button>
    </div>
  );
}
