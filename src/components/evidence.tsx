import { engagementParts, formatDate, hostOf, plural, sourceLabel, truncate } from "@/lib/format";
import { clusterViews, sourceHealth, stateText } from "@/lib/engine/view";
import type { ResearchReport } from "@/lib/engine/schema";
import { SignalBar } from "./ui";
import { ReliabilityBadge } from "./reliability-badge";

export function SourceHealthLine({ report, pressFound = false }: { report: ResearchReport; pressFound?: boolean }) {
  const h = sourceHealth(report, { pressFound });
  return (
    <div className="space-y-1.5 text-sm">
      <p>
        <span className="text-muted">Ont répondu : </span>
        {h.active.length ? h.active.map(sourceLabel).join(", ") : "aucune source"}
      </p>
      {h.failing.length > 0 && (
        <p className="text-warn">
          Couverture incomplète : {h.failing.map((f) => `${sourceLabel(f.source)} (${stateText(f.state)})`).join(", ")}
        </p>
      )}
    </div>
  );
}

/** Rail des preuves : les histoires classées, avec leur poids d'engagement. */
export function EvidenceRail({ report, label, limit = 10, pressFound = false }: { report: ResearchReport; label: string | null; limit?: number; pressFound?: boolean }) {
  const clusters = clusterViews(report, limit);
  const max = Math.max(1, ...clusters.map((c) => c.engagement));
  return (
    <section aria-label={label ? `Preuves pour ${label}` : "Preuves"} className="space-y-6">
      {label && <h3 className="text-lg font-semibold">{label}</h3>}
      <SourceHealthLine report={report} pressFound={pressFound} />
      {clusters.length === 0 && <p className="text-muted">Le moteur n&apos;a rien trouvé sur la période.</p>}
      <ol className="space-y-6">
        {clusters.map((c) => (
          <li key={c.index}>
            <SignalBar value={c.engagement} max={max} label={`Engagement total : ${plural(c.engagement, "réaction", "réactions")}`} />
            {(() => {
              const only = c.items.length === 1 ? c.items[0] : undefined;
              return only && only.title === c.title && only.url ? (
                <a href={only.url} target="_blank" rel="noopener noreferrer" className="mt-2 block font-medium leading-snug text-link hover:underline">
                  {truncate(c.title, 140)}
                </a>
              ) : (
                <p className="mt-2 font-medium leading-snug">{truncate(c.title, 140)}</p>
              );
            })()}
            <p className="mt-0.5 text-sm text-muted">
              {c.sources.map(sourceLabel).join(", ")}
              {c.engagement > 0 && `, ${plural(c.engagement, "réaction", "réactions")}`}
            </p>
            {c.items.length > 0 && !(c.items.length === 1 && c.items[0]?.title === c.title) && (
              <ul className="mt-2 space-y-1.5 border-l border-line pl-3">
                {c.items.map((r, i) => {
                  const parts = engagementParts(r.engagement, 2);
                  return (
                    <li key={r.candidate_id ?? `${c.index}-${i}`} className="text-sm leading-snug">
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                          {truncate(r.title, 100)}
                        </a>
                      ) : (
                        <span>{truncate(r.title, 100)}</span>
                      )}
                      <span className="block text-xs text-muted">
                        {sourceLabel(r.source)}
                        {r.url && hostOf(r.url) ? ` (${hostOf(r.url)})` : ""}
                        {r.published_at ? `, ${formatDate(r.published_at)}` : ""}
                        {parts.length ? `, ${parts.join(", ")}` : ""}
                        <ReliabilityBadge url={r.url} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
