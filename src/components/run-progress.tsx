"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Progress } from "@/lib/progress";
import type { RunStatus } from "@/lib/types";
import { ProgressView } from "./progress-view";

interface Snapshot {
  status: RunStatus;
  startedAt: string | null;
  log: string[];
  progress: Progress;
}

const STEP_TEXT: Record<RunStatus, string> = {
  queued: "En attente : un autre run est en cours.",
  collecting: "Le moteur interroge les sources en parallèle. Compte quelques minutes.",
  synthesizing: "Collecte terminée. Claude rédige le brief.",
  done: "Prêt.",
  failed: "Échec.",
};

/** Suit un run en cours et recharge la page dès qu'il se termine. */
export function RunProgress({ id, initial }: { id: string; initial: Snapshot }) {
  const router = useRouter();
  const [snap, setSnap] = useState(initial);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const res = await fetch(`/api/runs/${id}`, { cache: "no-store" });
        if (!res.ok) return;
        const next = (await res.json()) as Snapshot;
        if (stop) return;
        setSnap(next);
        if (next.status === "done" || next.status === "failed") {
          stop = true;
          router.refresh();
        }
      } catch {
        /* serveur en redémarrage : on réessaie au prochain tour */
      }
    };
    const t = setInterval(poll, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [id, router]);

  useEffect(() => {
    const t = setInterval(() => {
      setElapsed(snap.startedAt ? Math.max(0, Math.round((Date.now() - new Date(snap.startedAt).getTime()) / 1000)) : 0);
    }, 1000);
    return () => clearInterval(t);
  }, [snap.startedAt]);

  const mm = Math.floor(elapsed / 60);
  const ss = String(elapsed % 60).padStart(2, "0");

  return (
    <section aria-live="polite" className="max-w-2xl">
      <div className="h-1 w-full overflow-hidden rounded-full bg-line">
        <div className="working-bar h-full w-full rounded-full bg-signal" />
      </div>
      <p className="mt-4 text-lg">{STEP_TEXT[snap.status]}</p>
      {snap.startedAt && <p className="mt-1 text-sm text-muted">Démarré il y a {mm} min {ss} s</p>}
      <div className="mt-5">
        <ProgressView progress={snap.progress} />
      </div>
      {snap.log.length > 0 && (
        <details className="mt-6 text-sm">
          <summary className="cursor-pointer text-muted">Journal du moteur</summary>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-surface p-3 text-[0.8rem] leading-relaxed text-muted">
            {snap.log.join("\n")}
          </pre>
        </details>
      )}
    </section>
  );
}
