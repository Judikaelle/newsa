"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { MorningStep } from "@/lib/dashboard/morning";

const ICON = { todo: "○", active: "◐", done: "●", failed: "✕" } as const;

/** Avancement du point du matin ; recharge l'accueil quand il est terminé. */
export function MorningPoller({ initial }: { initial: { running: boolean; steps: MorningStep[] } }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  useEffect(() => {
    if (!initial.running) return;
    let stop = false;
    const t = setInterval(async () => {
      try {
        const next = (await (await fetch("/api/matin", { cache: "no-store" })).json()) as { running: boolean; steps: MorningStep[] };
        if (stop) return;
        setS(next);
        if (!next.running) {
          stop = true;
          router.refresh();
        }
      } catch {
        /* serveur en redémarrage */
      }
    }, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [initial.running, router]);
  if (!s.running) return null;
  return (
    <div aria-live="polite" className="space-y-2">
      <div className="h-1 w-full max-w-md overflow-hidden rounded-full bg-line">
        <div className="working-bar h-full w-full rounded-full bg-signal" />
      </div>
      <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {s.steps.map((st) => (
          <li key={st.label} className={st.state === "done" ? "text-ok" : st.state === "failed" ? "text-warn" : st.state === "active" ? "font-semibold" : "text-muted"}>
            <span aria-hidden className={st.state === "active" ? "animate-pulse" : ""}>
              {ICON[st.state]}
            </span>{" "}
            {st.label}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">Compte deux à quatre minutes. Tu peux continuer à lire ailleurs.</p>
    </div>
  );
}
