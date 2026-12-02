import type { RunStatus } from "@/lib/types";

const STATUS_TEXT: Record<RunStatus, string> = {
  queued: "En file",
  collecting: "Collecte",
  synthesizing: "Rédaction",
  done: "Prêt",
  failed: "Échec",
};

export function StatusTag({ status, cancelled = false }: { status: RunStatus; cancelled?: boolean }) {
  if (cancelled) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted">
        <span aria-hidden className="size-2 rounded-full bg-muted" />
        Annulé
      </span>
    );
  }
  const tone =
    status === "done"
      ? "text-ok"
      : status === "failed"
        ? "text-warn"
        : "text-ink";
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${tone}`}>
      <span
        aria-hidden
        className={`size-2 rounded-full ${status === "done" ? "bg-ok" : status === "failed" ? "bg-warn" : "animate-pulse bg-signal"}`}
      />
      {STATUS_TEXT[status]}
    </span>
  );
}

/**
 * Barre d'engagement : seul usage du jaune « signal ».
 * Échelle logarithmique pour que 50 et 5 000 réactions restent comparables à l'œil.
 */
export function SignalBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 && value > 0 ? Math.max(4, (Math.log10(value + 1) / Math.log10(max + 1)) * 100) : 0;
  return (
    <div className="h-1.5 w-full rounded-full bg-line" role="img" aria-label={label}>
      <div className="h-full rounded-full bg-signal" style={{ width: `${pct}%` }} />
    </div>
  );
}

export const inputCls =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink placeholder:text-muted focus:border-link focus:outline-none";
export const selectCls =
  "rounded-lg border border-line bg-surface px-3 py-2 text-ink focus:border-link focus:outline-none";
export const primaryBtn =
  "inline-flex items-center justify-center rounded-lg bg-ink px-4 py-2 font-semibold text-paper transition-opacity hover:opacity-85 disabled:opacity-50";
export const quietBtn =
  "inline-flex items-center justify-center rounded-lg border border-line px-3 py-1.5 text-sm text-ink transition-colors hover:bg-surface disabled:opacity-50";
