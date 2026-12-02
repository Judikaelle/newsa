import type { Progress } from "@/lib/progress";

const STEP_ICON = { todo: "○", active: "◐", done: "●" } as const;

/** Étapes et sources d'une recherche ou d'un relevé en cours. */
export function ProgressView({ progress }: { progress: Progress }) {
  return (
    <div className="space-y-3">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {progress.steps.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="text-line">—</span>}
            <span
              className={s.state === "done" ? "text-ok" : s.state === "active" ? "font-semibold text-ink" : "text-muted"}
              aria-current={s.state === "active" ? "step" : undefined}
            >
              <span aria-hidden className={s.state === "active" ? "animate-pulse" : ""}>
                {STEP_ICON[s.state]}
              </span>{" "}
              {s.label}
            </span>
          </li>
        ))}
      </ol>
      {progress.sources.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Sources">
          {progress.sources.map((s) => (
            <li
              key={s.label}
              className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ${
                s.state === "failed" ? "text-warn ring-warn/40" : s.state === "done" ? "text-ink ring-line" : "animate-pulse text-muted ring-line"
              }`}
            >
              {s.label}
              {s.state === "done" && s.count !== undefined ? ` · ${s.count}` : s.state === "failed" ? " · échec" : s.state === "done" ? " ✓" : "…"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
