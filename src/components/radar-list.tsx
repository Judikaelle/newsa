"use client";

import { Star } from "lucide-react";
import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { startResearch, toggleRadarFavorite } from "@/app/actions";
import { relativeTime } from "@/lib/format";
import type { RadarItem, RadarSource } from "@/lib/radar";
import type { Discussion } from "@/lib/radar-discussions";
import { RadarThumb } from "./radar-thumb";
import { inputCls } from "./ui";

export interface RadarRow extends RadarItem {
  readonly source: RadarSource;
  readonly isNew: boolean;
  readonly favorite: boolean;
  readonly discussions: readonly Discussion[];
  /** Favoris GitHub : progression des étoiles. */
  readonly growth?: { readonly sinceAdded: number | null; readonly week: number | null; readonly addedAt: string } | null;
}

const BADGE_TONE = { ok: "border-ok/50 text-ok", warn: "border-warn/50 text-warn", muted: "border-line text-muted" } as const;
const nf = new Intl.NumberFormat("fr-FR");

/** Sujet d'un brief : le nom lisible de l'élément. Pure. */
export function briefTopic(row: Pick<RadarRow, "title" | "source">): string {
  const t = row.source === "github" || row.source === "huggingface" ? row.title.split("/").at(-1)!.replace(/[-_]+/g, " ") : row.title;
  return t.slice(0, 200);
}

function FavoriteButton({ on }: { on: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      aria-pressed={on}
      title={on ? "Retirer de « À regarder »" : "Ajouter à « À regarder »"}
      aria-label={on ? "Retirer de « À regarder »" : "Ajouter à « À regarder »"}
      className="rounded p-1 text-muted hover:text-ink disabled:opacity-50 aria-pressed:text-signal"
    >
      <Star aria-hidden="true" className="size-4" fill={on ? "currentColor" : "none"} strokeWidth={1.75} />
    </button>
  );
}

function BriefButton() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="text-link hover:underline disabled:opacity-50">
      {pending ? "Lancement…" : "Faire un brief"}
    </button>
  );
}

/** « 3 841 j'aime » → le nombre en gras, l'unité en petit dessous. Pure, testée. */
export function splitMetric(text: string): { value: string; unit: string } {
  // L'unité commence par une lettre : « 59,99 € » reste d'un seul tenant.
  const m = text.match(/^([+\-−]?[\d\s\u202f,.]*\d(?:\s?[KMB])?)\s+(\p{L}.*)$/u);
  return m ? { value: m[1]!, unit: m[2]! } : { value: text, unit: "" };
}

function Metric({ text }: { text: string }) {
  const { value, unit } = splitMetric(text);
  return (
    <span className="leading-tight">
      <span className="block font-semibold tabular-nums text-ink">{value}</span>
      {unit && <span className="block text-xs text-muted">{unit}</span>}
    </span>
  );
}

function Row({ row, rank, briefCost, briefEnabled }: { row: RadarRow; rank: number; briefCost: string | null; briefEnabled: boolean }) {
  const wide = row.source === "steam" || row.source === "papers";
  return (
    <li className="flex gap-4 border-b border-line py-4 last:border-b-0">
      <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-sm text-muted">{rank}</span>
      {row.source !== "lobsters" && row.source !== "jdh" && <RadarThumb src={row.image} name={row.title} wide={wide} />}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {row.isNew && <span className="rounded-full bg-signal-soft px-1.5 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wide text-ink">Nouveau</span>}
          <a href={row.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink [overflow-wrap:anywhere] hover:text-link hover:underline">
            {row.title}
          </a>
        </div>
        {row.description && <p className="text-sm text-muted">{row.description}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {(row.badges ?? []).map((b) => (
            <span key={b.text} title={b.title} className={`rounded-full border px-2 py-0.5 font-medium ${BADGE_TONE[b.tone]}`}>
              {b.text}
            </span>
          ))}
          {row.chips.map((c) => (
            <span key={c} className="rounded-full bg-surface px-2 py-0.5 text-ink">
              {c}
            </span>
          ))}
          {row.extra.map((e) => (
            <span key={e}>{e}</span>
          ))}
          {row.createdAt && <span>{relativeTime(row.createdAt)}</span>}
          {row.discussionUrl && (
            <a href={row.discussionUrl} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
              discussion
            </a>
          )}
          {row.discussions.map((d) => (
            <a
              key={d.url}
              href={d.url}
              target="_blank"
              rel="noopener noreferrer"
              title={`${d.points} points, ${d.comments} commentaires`}
              className="rounded-full border border-link/40 px-2 py-0.5 text-link hover:bg-surface"
            >
              En discussion sur {d.site} · {nf.format(d.comments)} comm.
            </a>
          ))}
          {briefEnabled && (
            <form action={startResearch} title={briefCost ?? undefined}>
              <input type="hidden" name="topic" value={briefTopic(row)} />
              <BriefButton />
            </form>
          )}
        </div>
        {row.growth && (
          <p className="text-xs text-muted">
            Ajouté {relativeTime(row.growth.addedAt)}
            {row.growth.sinceAdded !== null && <> · {row.growth.sinceAdded >= 0 ? "+" : ""}{nf.format(row.growth.sinceAdded)} étoiles depuis</>}
            {row.growth.week !== null && <> · {row.growth.week >= 0 ? "+" : ""}{nf.format(row.growth.week)} sur 7 jours</>}
            {row.growth.sinceAdded === null && " · progression des étoiles au prochain relevé (toutes les 6 h)"}
          </p>
        )}
      </div>
      {/* Colonne fixe : le chiffre (votes, étoiles, j'aime…) et le favori restent alignés d'une ligne à l'autre. */}
      <div className="flex w-24 shrink-0 flex-col items-end gap-1 text-right">
        {row.metric && <Metric text={row.metric} />}
        <form action={toggleRadarFavorite}>
          <input type="hidden" name="url" value={row.url} />
          <input type="hidden" name="source" value={row.source} />
          <input type="hidden" name="title" value={row.title} />
          {row.description && <input type="hidden" name="description" value={row.description.slice(0, 500)} />}
          {row.image && <input type="hidden" name="image" value={row.image} />}
          {row.metric && <input type="hidden" name="metric" value={row.metric.slice(0, 80)} />}
          <FavoriteButton on={row.favorite} />
        </form>
      </div>
    </li>
  );
}

/** Liste du Radar, filtrable au clavier sans recharger. */
export function RadarList({ rows, briefCost, briefEnabled, empty }: { rows: readonly RadarRow[]; briefCost: string | null; briefEnabled: boolean; empty: string }) {
  const [query, setQuery] = useState("");
  const [onlyNew, setOnlyNew] = useState(false);
  const newCount = rows.filter((r) => r.isNew).length;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) => (!onlyNew || r.isNew) && (!q || [r.title, r.description ?? "", ...r.chips, ...(r.badges ?? []).map((b) => b.text)].join(" ").toLowerCase().includes(q)),
    );
  }, [rows, query, onlyNew]);

  if (!rows.length) return <p className="text-muted">{empty}</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrer : agent, rust, GGUF, Platine…"
          aria-label="Filtrer la liste"
          className={`${inputCls} max-w-xs py-1.5 text-sm`}
        />
        {newCount > 0 && (
          <label className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
            Nouveaux seulement ({newCount})
          </label>
        )}
        {(query || onlyNew) && <span className="text-sm text-muted">{shown.length} sur {rows.length}</span>}
      </div>
      {shown.length ? (
        <ol>
          {shown.map((r) => (
            <Row key={r.url} row={r} rank={rows.indexOf(r) + 1} briefCost={briefCost} briefEnabled={briefEnabled} />
          ))}
        </ol>
      ) : (
        <p className="text-muted">Rien ne correspond au filtre.</p>
      )}
    </div>
  );
}
