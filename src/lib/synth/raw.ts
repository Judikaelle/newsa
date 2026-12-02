import { engagementParts, formatDate, sourceLabel, truncate } from "../format";
import { reportsOf, type ParsedResearch } from "../engine/schema";
import type { Synthesizer } from "./index";
import type { PressHit } from "../presse/search";

/** Brief déterministe, sans IA : les groupes d'histoires les mieux classés et leurs liens. */
export function rawBrief(topic: string, parsed: ParsedResearch, press: readonly PressHit[] = []): string {
  const out: string[] = [`# ${topic}`, ""];
  if (press.length) {
    out.push("## Dans la presse", "");
    for (const a of press.slice(0, 10)) out.push(`- [${truncate(a.title, 120)}](${a.url}) · ${a.source}${a.published ? ` · ${formatDate(a.published)}` : ""}`);
    out.push("");
  }
  for (const { label, report } of reportsOf(parsed)) {
    if (label) out.push(`## ${label}`, "");
    out.push(`*Brief brut (sans IA) — ${report.window_days} derniers jours, ${report.results.length} éléments classés.*`, "");
    const top = report.clusters.slice(0, 8);
    if (!top.length) {
      out.push("Aucun élément trouvé sur la période.", "");
      continue;
    }
    out.push(label ? "### Histoires principales" : "## Histoires principales", "");
    top.forEach((c, idx) => {
      const items = report.results.filter((r) => r.cluster === idx).slice(0, 3);
      out.push(`**${idx + 1}. ${truncate(c.title, 160)}** — ${c.sources.map(sourceLabel).join(", ")}`);
      if (c.summary && c.summary !== c.title) out.push(`${truncate(c.summary, 280)}`);
      for (const r of items) {
        const meta = [sourceLabel(r.source), formatDate(r.published_at), ...engagementParts(r.engagement, 2)].filter(Boolean);
        out.push(`- ${r.url ? `[${truncate(r.title, 110)}](${r.url})` : truncate(r.title, 110)} · ${meta.join(" · ")}`);
      }
      out.push("");
    });
  }
  return out.join("\n");
}

export const rawSynthesizer: Synthesizer = {
  name: "none",
  async synthesize({ topic, parsed, press }) {
    return rawBrief(topic, parsed, press);
  },
};
