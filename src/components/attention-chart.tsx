import { attentionFor, attentionTrend } from "@/lib/signals/attention";

const nf = new Intl.NumberFormat("fr-FR");
const df = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });

/** Barres des vues Wikipédia sur 30 jours (composant serveur, données mises en cache). */
export async function AttentionChart({
  query,
  langs,
  article,
}: {
  query: string;
  langs: readonly string[];
  article?: { lang: string; title: string };
}) {
  const a = await attentionFor(query, langs, article);
  if (!a) return null;
  const max = Math.max(1, ...a.days.map((d) => d.views));
  const peak = a.days.reduce((p, d) => (d.views > p.views ? d : p), a.days[0]!);
  const trend = attentionTrend(a.days);
  const w = 300;
  const h = 64;
  const bw = w / a.days.length;
  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">Attention sur Wikipédia</span>
        <span className={trend.ratio >= 1.3 ? "text-ok" : trend.ratio <= 0.7 ? "text-muted" : "text-ink"}>{trend.label}</span>
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-16 w-full" role="img" aria-label={`Vues quotidiennes de l'article ${a.article} sur 30 jours, pic le ${peak.date} avec ${peak.views} vues`}>
        {a.days.map((d, i) => {
          const bh = Math.max(1, (d.views / max) * (h - 2));
          return (
            <rect key={d.date} x={i * bw + 0.5} y={h - bh} width={Math.max(1, bw - 1)} height={bh} rx="1" fill={i >= a.days.length - 7 ? "var(--signal)" : "var(--line)"}>
              <title>{`${df.format(new Date(d.date))} : ${nf.format(d.views)} vues`}</title>
            </rect>
          );
        })}
      </svg>
      <p className="text-xs text-muted">
        Article{" "}
        <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
          {a.article}
        </a>{" "}
        ({a.lang}) · pic le {df.format(new Date(peak.date))} : {nf.format(peak.views)} vues · 7 derniers jours en couleur
      </p>
    </figure>
  );
}
