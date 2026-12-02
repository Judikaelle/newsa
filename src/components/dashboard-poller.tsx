"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Progress } from "@/lib/progress";
import { ProgressView } from "./progress-view";

/** Pendant un relevé : affiche sa progression et recharge la page quand il se termine. */
export function DashboardPoller({ zone, lastDoneId, initialRunning }: { zone: string; lastDoneId: string | null; initialRunning: boolean }) {
  const router = useRouter();
  const [running, setRunning] = useState(initialRunning);
  const [progress, setProgress] = useState<Progress | null>(null);

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/tableau?zone=${encodeURIComponent(zone)}`, { cache: "no-store" });
        if (!res.ok || stop) return;
        const s = (await res.json()) as { running: boolean; lastDoneId: string | null; progress: Progress };
        setRunning(s.running);
        setProgress(s.progress);
        if (s.lastDoneId !== lastDoneId || (!s.running && initialRunning)) {
          stop = true;
          router.refresh();
        }
      } catch {
        /* serveur en redémarrage : prochain tour */
      }
    };
    void poll();
    const t = setInterval(poll, running ? 3000 : 30_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [zone, lastDoneId, running, initialRunning, router]);

  if (!running) return null;
  return (
    <div aria-live="polite" className="space-y-2">
      <div className="h-1 w-full max-w-xl overflow-hidden rounded-full bg-line">
        <div className="working-bar h-full w-full rounded-full bg-signal" />
      </div>
      <p className="text-sm">Relevé en cours : presse, recherches Google, Wikipédia, réseaux… (une à deux minutes)</p>
      {progress && <ProgressView progress={progress} />}
    </div>
  );
}
