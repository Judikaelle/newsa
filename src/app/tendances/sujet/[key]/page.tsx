import { firstParams } from "@/lib/params";
import type { Metadata } from "next";
import { CostHint } from "@/components/cost-hint";
import Link from "next/link";
import { notFound } from "next/navigation";
import { startResearch, writeTopicSheet } from "@/app/actions";
import { Markdown } from "@/components/markdown";
import { SubmitButton } from "@/components/submit-button";
import { readingPrefsRepo } from "@/lib/repo";
import { AttentionChart } from "@/components/attention-chart";
import { Intensity, SignalPills } from "@/components/dashboard";
import { ReliabilityBadge } from "@/components/reliability-badge";
import { primaryBtn, quietBtn } from "@/components/ui";
import { dashboardStore } from "@/lib/dashboard/scheduler";
import { formatDateTime, hostOf, relativeTime, truncate } from "@/lib/format";
import { SIGNAL_LABELS } from "@/lib/signals";
import { loadTrendsConfig } from "@/lib/trends/config";
import { lifecycle } from "@/lib/dashboard/lifecycle";
import { PATH_LABELS, propagationOf, sameStory } from "@/lib/dashboard/propagation";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ fiche?: string }> };

const WIKI_LANG: Readonly<Record<string, string[]>> = { france: ["fr", "en"], monde: ["en", "fr"] };

function topicHistory(key: string) {
  if (!/^[a-f0-9]{6,20}$/.test(key)) return null;
  const store = dashboardStore();
  const appearances = store.historyOf(key);
  if (!appearances.length) return null;
  const last = appearances[appearances.length - 1]!;
  const snapshots = store.doneSince(last.zone, appearances[0]!.createdAt);
  const byShot = new Map(appearances.map((a) => [a.snapshotId, a]));
  return { appearances, last, timeline: snapshots.map((s) => ({ at: s.createdAt, topic: byShot.get(s.id) ?? null })) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const h = topicHistory((await params).key);
  return { title: h ? h.last.name : "Sujet introuvable" };
}

/** Courbe du score sur tous les relevés de la zone depuis l'apparition du sujet. */
function ScoreChart({ timeline }: { timeline: Array<{ at: string; topic: { score: number; rank: number } | null }> }) {
  if (timeline.length < 2) return <p className="text-sm text-muted">Un seul relevé pour l&apos;instant : la courbe se dessinera au fil des prochains.</p>;
  const w = 600;
  const h = 120;
  const max = Math.max(1, ...timeline.map((p) => p.topic?.score ?? 0));
  const step = w / (timeline.length - 1);
  const y = (v: number) => h - 8 - (v / max) * (h - 20);
  const pts = timeline.map((p, i) => `${(i * step).toFixed(1)},${y(p.topic?.score ?? 0).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`-6 0 ${w + 12} ${h}`} className="h-32 w-full" role="img" aria-label="Score du sujet à chaque relevé">
      <line x1="0" y1={h - 8} x2={w} y2={h - 8} stroke="var(--line)" />
      <polyline points={pts} fill="none" stroke="var(--signal)" strokeWidth="2.5" strokeLinejoin="round" />
      {timeline.map((p, i) => (
        <circle key={p.at} cx={i * step} cy={y(p.topic?.score ?? 0)} r="3.5" fill={p.topic ? "var(--signal)" : "var(--line)"}>
          <title>{`${formatDateTime(p.at)} : ${p.topic ? `rang ${p.topic.rank}, score ${Math.round(p.topic.score)}` : "absent du relevé"}`}</title>
        </circle>
      ))}
    </svg>
  );
}

export default async function TopicPage({ params, searchParams }: Props) {
  const key = (await params).key;
  const sheetFailed = firstParams(await searchParams).fiche === "echec";
  const h = topicHistory(key);
  if (!h) notFound();
  const { last, appearances, timeline } = h;
  let zoneLabel = last.zone;
  try {
    zoneLabel = loadTrendsConfig().zones[last.zone] ?? last.zone;
  } catch {
    /* libellé brut */
  }
  const wikiEvidence = last.evidence.find((e) => e.signal === "wiki" && e.url);
  const wikiArticle = wikiEvidence?.url?.match(/^https:\/\/(\w+)\.wikipedia\.org\/wiki\/(.+)$/);
  const names = [...new Set(appearances.map((a) => a.name))];
  type TopicLink = { title: string; url: string; source: string; signal: string; video?: boolean; sourceUrl?: string | null };
  const links = last.evidence.flatMap<TopicLink>((e) =>
    e.links?.length ? e.links.map((l) => ({ ...l, signal: e.signal })) : e.url ? [{ title: e.title, url: e.url, source: e.sourceName ?? (hostOf(e.url) || SIGNAL_LABELS[e.signal]), signal: e.signal, sourceUrl: e.sourceUrl ?? null }] : [],
  );
  const best = appearances.reduce((b, a) => (a.rank < b.rank ? a : b), appearances[0]!);
  const life = lifecycle(timeline);
  const sheet = readingPrefsRepo().sheet(key);
  const prop = propagationOf(appearances.map((a) => ({ at: a.createdAt, signals: [...new Set(a.evidence.map((e) => e.signal))] })));
  const store = dashboardStore();
  let zoneLabels: Record<string, string> = {};
  let otherZoneIds: string[] = [];
  try {
    const cfg = loadTrendsConfig();
    zoneLabels = cfg.zones;
    otherZoneIds = Object.keys(cfg.tableau.zones).filter((z) => z !== last.zone);
  } catch {
    /* sans configuration : pas de comparaison entre zones */
  }
  const alsoIn = otherZoneIds.filter((z) => {
    const s = store.recentDone(z, 1)[0];
    return s ? store.topicsOf(s.id).some((x) => sameStory(last, x)) : false;
  });

  return (
    <article className="space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted">
          <Link href={`/tendances?zone=${last.zone}`} className="text-link hover:underline">
            ← Tendances {zoneLabel}
          </Link>
        </p>
        <h1 className="display text-[clamp(2rem,4.5vw,3.2rem)]">{last.name}</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <Intensity score={last.score} />
          <span>Démarré {relativeTime(appearances[0]!.createdAt)}</span>
          <span className={life.ended ? "font-medium text-muted" : "font-medium text-ok"}>{life.label}</span>
          <span>
            Présent dans {appearances.length} relevé{appearances.length > 1 ? "s" : ""} sur {timeline.length}
          </span>
          <span>Meilleur rang : {best.rank}</span>
        </div>
        {last.summary && <p className="max-w-[68ch] font-serif text-lg leading-relaxed">{last.summary}</p>}
        <SignalPills t={last} />
        <div className="flex flex-wrap gap-2 pt-2">
          <form action={startResearch}>
            <input type="hidden" name="topic" value={last.name} />
            <input type="hidden" name="depth" value="default" />
            <input type="hidden" name="days" value="7" />
            <button className={primaryBtn}>Faire un brief</button>
          </form>
          <Link href={`/veille?topic=${encodeURIComponent(last.name)}`} className={quietBtn}>
            Suivre ce sujet
          </Link>
        </div>
      </header>

      <section id="fiche" aria-labelledby="fiche-titre" className="max-w-[72ch] space-y-3 rounded-xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="fiche-titre" className="text-lg font-semibold">
            Fiche du sujet
          </h2>
          {sheet && <span className="text-xs text-muted">rédigée {relativeTime(sheet.createdAt)}</span>}
        </div>
        {sheet ? (
          <Markdown>{sheet.markdown}</Markdown>
        ) : (
          <p className="text-sm text-muted">En bref, chronologie, acteurs et positions, points de vue opposés, enjeux : toujours le même plan, rédigé par Claude à partir des lectures ci-dessous.</p>
        )}
        <form action={writeTopicSheet}>
          <input type="hidden" name="key" value={key} />
          <CostHint cost={{ kind: "fiche" }} className="mb-2" />
          <SubmitButton label={sheet ? "Mettre à jour la fiche" : "Rédiger la fiche"} pending="Claude rédige la fiche…" className={sheet ? quietBtn : primaryBtn} />
        </form>
        {sheetFailed && <p className="text-sm text-warn">La fiche n&apos;a pas pu être rédigée (Claude indisponible ?). Réessaie dans un instant.</p>}
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="evolution" className="space-y-3">
          <h2 id="evolution" className="text-lg font-semibold">
            Dans les relevés
          </h2>
          <ScoreChart timeline={timeline} />
          <ol className="space-y-1 text-sm">
            {[...timeline].reverse().slice(0, 12).map((p) => (
              <li key={p.at} className="flex justify-between gap-4 border-b border-line py-1">
                <span className="text-muted">{formatDateTime(p.at)}</span>
                <span>{p.topic ? `rang ${p.topic.rank} · score ${Math.round(p.topic.score)}` : "absent"}</span>
              </li>
            ))}
          </ol>
          {names.length > 1 && <p className="text-xs text-muted">Aussi nommé : {names.filter((n) => n !== last.name).join(" · ")}</p>}
        </section>

        <section aria-label="Attention et propagation" className="space-y-6">
          <div className="space-y-2">
            <h2 className="text-lg font-semibold">Propagation</h2>
            {prop.path && <p className="text-sm font-medium">↗ {PATH_LABELS[prop.path]}</p>}
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              {prop.entries.map((e, i) => (
                <li key={e.signal} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden className="text-muted">→</span>}
                  <span title={formatDateTime(e.at)}>
                    {SIGNAL_LABELS[e.signal]} <span className="text-xs text-muted">({formatDateTime(e.at)})</span>
                  </span>
                </li>
              ))}
            </ol>
            {alsoIn.length > 0 && <p className="text-sm">⇄ Aussi dans les tendances {alsoIn.map((z) => zoneLabels[z] ?? z).join(", ")}.</p>}
            <p className="text-xs text-muted">Ordre d&apos;arrivée des signaux au fil des relevés (presse, réseaux, recherches, Wikipédia).</p>
          </div>
          <AttentionChart
            query={last.name}
            langs={WIKI_LANG[last.zone] ?? ["fr", "en"]}
            article={wikiArticle ? { lang: wikiArticle[1]!, title: decodeURIComponent(wikiArticle[2]!).replace(/_/g, " ") } : undefined}
          />
        </section>
      </div>

      <section aria-labelledby="lectures" className="space-y-3">
        <h2 id="lectures" className="text-lg font-semibold">
          Lectures ({links.length})
        </h2>
        <ul className="grid gap-x-8 gap-y-2 md:grid-cols-2">
          {links.map((l) => (
            <li key={l.url} className="text-sm leading-snug">
              <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                {l.video && <span title="Vidéo">▶ </span>}
                {truncate(l.title, 120)}
              </a>
              <span className="text-xs text-muted"> — {l.source}</span>
              <ReliabilityBadge url={l.sourceUrl ?? l.url} />
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
