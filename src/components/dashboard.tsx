import Link from "next/link";
import { CostHint } from "./cost-hint";
import { muteTopic, refreshDashboard, startResearch, summarizeDashboard } from "@/app/actions";
import { Markdown } from "./markdown";
import { SubmitButton } from "./submit-button";
import type { DashboardView, TopicView } from "@/lib/dashboard/view";
import { MOMENTUM_LABELS, type Momentum } from "@/lib/dashboard/store";
import { hostOf, relativeTime, truncate } from "@/lib/format";
import { SIGNAL_LABELS } from "@/lib/signals";
import { intensity, signalPills } from "@/lib/dashboard/labels";
import { PATH_LABELS } from "@/lib/dashboard/propagation";
import { DashboardPoller } from "./dashboard-poller";
import { MarkSeen } from "./mark-seen";
import { seenCookie } from "@/lib/dashboard/view";
import { SafeImage } from "./safe-image";
import { ReliabilityBadge } from "./reliability-badge";
import { lookupReliability } from "@/lib/reliability";
import { primaryBtn, quietBtn } from "./ui";

const MOMENTUM_STYLE: Readonly<Record<Momentum, string>> = {
  nouveau: "bg-signal text-paper",
  retour: "border border-signal text-ink",
  hausse: "border border-ok text-ok",
  stable: "border border-line text-muted",
  installe: "border border-line text-ink",
  baisse: "border border-line text-muted",
};

const MOMENTUM_ICON: Readonly<Record<Momentum, string>> = { nouveau: "✦", retour: "↺", hausse: "↑", stable: "→", installe: "●", baisse: "↓" };

/** Petite courbe du score sur les derniers relevés. */
export function Sparkline({ values }: { values: readonly number[] }) {
  if (values.length < 2) return null;
  const w = 96;
  const h = 24;
  const max = Math.max(1, ...values);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Évolution sur les derniers relevés" className="overflow-visible">
      <polyline points={pts} fill="none" stroke="var(--signal)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={(values.length - 1) * step} cy={h - 2 - ((values[values.length - 1] ?? 0) / max) * (h - 4)} r="2.5" fill="var(--signal)" />
    </svg>
  );
}

type Link_ = { title: string; url: string; source: string; video?: boolean; sourceUrl?: string | null };

/** Les lectures d'un sujet : articles de presse d'abord, puis les autres preuves. */
function topicLinks(t: TopicView): Link_[] {
  const seen = new Set<string>();
  return t.evidence
    .flatMap<Link_>((e) =>
      e.links?.length
        ? e.links.map((l) => ({ title: l.title, url: l.url, source: l.source, video: l.video }))
        : e.url
          ? [{ title: e.title, url: e.url, source: e.sourceName ?? (hostOf(e.url) || SIGNAL_LABELS[e.signal]), sourceUrl: e.sourceUrl ?? null }]
          : [],
    )
    .filter((l) => !seen.has(l.url) && seen.add(l.url));
}

const topicImage = (t: TopicView) => t.evidence.find((e) => e.image)?.image ?? null;

/** Badges de propagation : chemin réseaux ↔ presse, signaux gagnés, autres zones. */
export function PropagationBadges({ t, zones }: { t: Pick<TopicView, "propagation" | "alsoIn">; zones: Readonly<Record<string, string>> }) {
  const p = t.propagation;
  const items: Array<{ text: string; title: string }> = [];
  if (p.path) items.push({ text: `↗ ${PATH_LABELS[p.path]}`, title: "Ordre d'arrivée des signaux au fil des relevés" });
  if (p.gained >= 2) items.push({ text: `+${p.gained} signaux`, title: `Signaux apparus depuis le premier relevé : ${p.entries.slice(-p.gained).map((e) => SIGNAL_LABELS[e.signal]).join(", ")}` });
  for (const z of t.alsoIn) items.push({ text: `⇄ Aussi ${zones[z] ?? z}`, title: `La même histoire est dans les tendances ${zones[z] ?? z}` });
  if (!items.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {items.map((i) => (
        <span key={i.text} title={i.title} className="rounded-full px-2 py-0.5 text-xs text-ink ring-1 ring-signal/60">
          {i.text}
        </span>
      ))}
    </span>
  );
}

export function NewForYou() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-link/15 px-2 py-0.5 text-xs font-medium text-link" title="Apparu depuis ton dernier passage">
      Nouveau pour toi
    </span>
  );
}

export function MomentumBadge({ m }: { m: Momentum }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${MOMENTUM_STYLE[m]}`}>
      <span aria-hidden>{MOMENTUM_ICON[m]}</span>
      {MOMENTUM_LABELS[m]}
    </span>
  );
}

/** Jauge d'intensité : 1 à 5 points. */
export function Intensity({ score }: { score: number }) {
  const n = intensity(score);
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`Intensité ${n} sur 5`} title={`Intensité ${n}/5 (score ${Math.round(score)})`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`size-1.5 rounded-full ${i <= n ? "bg-signal" : "bg-line"}`} />
      ))}
    </span>
  );
}

export function SignalPills({ t, max = 8 }: { t: Pick<TopicView, "evidence">; max?: number }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Signaux">
      {signalPills(t.evidence)
        .slice(0, max)
        .map((p) => (
          <li key={p.signal} title={p.tooltip} className="rounded-full bg-surface px-2.5 py-0.5 text-xs text-muted ring-1 ring-line">
            {p.text}
          </li>
        ))}
    </ul>
  );
}

function MuteMenu({ t, back }: { t: TopicView; back: string }) {
  return (
    <details className="relative text-sm">
      <summary className="cursor-pointer list-none text-muted hover:text-ink">Masquer</summary>
      <div className="absolute z-10 mt-1 flex gap-1 rounded-lg border border-line bg-surface p-1.5 shadow-lg">
        {([
          ["1", "1 jour"],
          ["7", "7 jours"],
          ["toujours", "Toujours"],
        ] as const).map(([days, label]) => (
          <form key={days} action={muteTopic}>
            <input type="hidden" name="key" value={t.key} />
            <input type="hidden" name="label" value={t.name} />
            <input type="hidden" name="days" value={days} />
            <input type="hidden" name="back" value={back} />
            <button className="whitespace-nowrap rounded px-2 py-0.5 hover:bg-line">{label}</button>
          </form>
        ))}
      </div>
    </details>
  );
}

function TopicActions({ t, compact, back }: { t: TopicView; compact?: boolean; back: string }) {
  const cls = compact ? "text-sm text-link hover:underline" : quietBtn;
  return (
    <div className={`flex flex-wrap items-center ${compact ? "gap-x-4 gap-y-1" : "gap-2"}`}>
      <form action={startResearch}>
        <input type="hidden" name="topic" value={t.name} />
        <input type="hidden" name="depth" value="default" />
        <input type="hidden" name="days" value="7" />
        <button className={cls}>Faire un brief</button>
      </form>
      <MuteMenu t={t} back={back} />
      {t.watchedAs ? (
        <Link href="/veille" className="rounded-full border border-link px-2 py-0.5 text-xs font-medium text-link" title={`Correspond à ta veille « ${t.watchedAs} »`}>
          Suivi
        </Link>
      ) : (
        <Link href={`/veille?topic=${encodeURIComponent(t.name)}`} className={cls}>
          Suivre
        </Link>
      )}
    </div>
  );
}

function ArticleList({ links, limit }: { links: Link_[]; limit?: number }) {
  return (
    <ul className="space-y-1.5">
      {links.slice(0, limit).map((l) => (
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
  );
}

/** La une : les trois premiers sujets en grand. */
function HeroCard({ t, rank, back, zones }: { t: TopicView; rank: number; back: string; zones: Readonly<Record<string, string>> }) {
  const links = topicLinks(t);
  const image = topicImage(t);
  const lead = links[0];
  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface">
      {image && <SafeImage src={image} alt="" className="size-full object-cover" wrapperClassName="aspect-[16/9] overflow-hidden bg-line" />}
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="display text-3xl text-muted" aria-label={`Rang ${rank}`}>
            {rank}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {t.newForYou && <NewForYou />}
            <Intensity score={t.score} />
            <MomentumBadge m={t.momentum} />
          </div>
        </div>
        <h3 className="display text-[1.55rem] leading-tight">
          <Link href={`/tendances/sujet/${t.key}`} className="hover:underline">
            {t.name}
          </Link>
        </h3>
        {t.summary && <p className="line-clamp-4 font-serif leading-relaxed">{t.summary}</p>}
        <PropagationBadges t={t} zones={zones} />
        <SignalPills t={t} max={4} />
        <div className="mt-auto space-y-3 pt-2">
          {lead && (
            <a href={lead.url} target="_blank" rel="noopener noreferrer" className="block text-sm leading-snug text-link hover:underline">
              Lire : {truncate(lead.title, 90)} <span className="text-muted">({lead.source})</span>
            </a>
          )}
          {lead && lookupReliability(lead.url) && (
            <p className="-mt-2">
              <ReliabilityBadge url={lead.url} />
            </p>
          )}
          {links.length > 1 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted hover:text-ink">Voir les {links.length} lectures</summary>
              <div className="mt-2">
                <ArticleList links={links} />
              </div>
            </details>
          )}
          <TopicActions t={t} compact back={back} />
        </div>
      </div>
    </li>
  );
}

/** La suite : liste compacte. */
function TopicRow({ t, rank, back, zones }: { t: TopicView; rank: number; back: string; zones: Readonly<Record<string, string>> }) {
  const links = topicLinks(t);
  const image = topicImage(t);
  return (
    <li className="grid gap-x-5 gap-y-2 py-5 sm:grid-cols-[2.5rem_minmax(0,1fr)_7rem]">
      <span className="display text-2xl text-muted" aria-label={`Rang ${rank}`}>
        {rank}
      </span>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-lg font-semibold leading-tight">
            <Link href={`/tendances/sujet/${t.key}`} className="hover:underline">
              {t.name}
            </Link>
          </h3>
          <MomentumBadge m={t.momentum} />
          {t.newForYou && <NewForYou />}
        </div>
        {t.summary && <p className="line-clamp-2 max-w-[70ch] text-[0.95rem] leading-relaxed text-muted">{t.summary}</p>}
        <PropagationBadges t={t} zones={zones} />
        <SignalPills t={t} />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {links.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-link hover:underline">
                {links.length > 1 ? `Voir les ${links.length} lectures` : "Lire"}
              </summary>
              <div className="mt-2 max-w-[70ch] border-l border-line pl-3">
                <ArticleList links={links} />
              </div>
            </details>
          )}
          <TopicActions t={t} compact back={back} />
        </div>
      </div>
      <div className="hidden space-y-2 sm:block">
        {image && <SafeImage src={image} alt="" className="aspect-[4/3] w-full rounded-md object-cover" />}
        <div className="flex items-center justify-between gap-2">
          <Intensity score={t.score} />
        </div>
        <Sparkline values={t.spark} />
        {t.firstSeen && t.momentum !== "nouveau" && <p className="text-xs text-muted">démarré {relativeTime(t.firstSeen)}</p>}
      </div>
    </li>
  );
}

export function Dashboard({
  view,
  zones,
  themes,
  theme,
  intervalHours,
  summaryFailed = false,
}: {
  view: DashboardView;
  zones: Readonly<Record<string, string>>;
  themes: Readonly<Record<string, string>>;
  theme: string;
  intervalHours: number;
  summaryFailed?: boolean;
}) {
  const snap = view.snapshot;
  const next = snap && intervalHours > 0 ? new Date(new Date(snap.createdAt).getTime() + intervalHours * 3600_000).toISOString() : null;
  const failedLast = view.lastAttempt?.status === "failed" && view.lastAttempt.id !== snap?.id ? view.lastAttempt : null;
  const down = snap?.signals.filter((s) => !s.ok) ?? [];

  return (
    <section aria-labelledby="tableau" className="space-y-6">
      <h2 id="tableau" className="sr-only">
        Tableau de bord
      </h2>
      <nav aria-label="Zones" className="flex flex-wrap gap-2">
        {Object.entries(zones).map(([id, label]) => (
          <Link
            key={id}
            href={`/tendances?zone=${id}&theme=${theme}`}
            aria-current={id === view.zone ? "page" : undefined}
            className="rounded-lg border border-line px-4 py-1.5 text-sm font-medium text-muted hover:text-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper"
          >
            {label}
          </Link>
        ))}
      </nav>
      <nav aria-label="Thèmes" className="flex flex-wrap gap-1.5">
        {Object.entries(themes).map(([id, label]) => (
          <Link
            key={id}
            href={`/tendances?zone=${view.zone}&theme=${id}`}
            aria-current={id === theme ? "page" : undefined}
            className="rounded-full border border-line px-3 py-1 text-sm text-muted hover:text-ink aria-[current=page]:border-signal aria-[current=page]:text-ink"
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        {snap ? (
          <span>
            Relevé {relativeTime(snap.finishedAt ?? snap.createdAt)}
            {next && !view.running ? `, prochain ${relativeTime(next)}` : ""}
            {snap.method === "mots" ? " (regroupement sans IA)" : ""}
            {view.newForYouCount > 0 && (
              <span className="font-medium text-link">
                {" "}
                · {view.newForYouCount} nouveau{view.newForYouCount > 1 ? "x" : ""} depuis ton dernier passage
              </span>
            )}
          </span>
        ) : (
          !view.running && <span>Aucun relevé pour l&apos;instant : lance le premier.</span>
        )}
        {!view.running && (
          <form action={refreshDashboard}>
            <input type="hidden" name="zone" value={view.zone} />
            <input type="hidden" name="theme" value={theme} />
            <button className={primaryBtn}>Lancer le relevé {zones[view.zone] ? `(${zones[view.zone]})` : ""}</button>
            <CostHint cost={{ kind: "releve", zone: view.zone }} className="mt-1" />
          </form>
        )}
      </div>
      <DashboardPoller zone={view.zone} lastDoneId={snap?.id ?? null} initialRunning={view.running} />
      {snap && <MarkSeen cookie={seenCookie(view.zone)} snapshotId={snap.id} />}
      {failedLast && <p className="text-sm text-warn">Le dernier relevé a échoué : {truncate(failedLast.error ?? "erreur inconnue", 200)}</p>}
      {down.length > 0 && (
        <p className="text-sm text-warn">Signaux indisponibles : {down.map((s) => `${SIGNAL_LABELS[s.signal]} (${s.error ?? "erreur"})`).join(", ")}</p>
      )}

      {snap && !view.running && (
        <section id="brief-tendances" aria-label="Brief des tendances" className="space-y-3">
          {snap.summary ? (
            <details open className="rounded-xl border border-line bg-surface p-5">
              <summary className="cursor-pointer text-lg font-semibold">Le brief des tendances</summary>
              <div className="mt-3">
                <Markdown>{snap.summary}</Markdown>
              </div>
              <form action={summarizeDashboard} className="mt-3">
                <input type="hidden" name="zone" value={view.zone} />
                <input type="hidden" name="theme" value={theme} />
                <SubmitButton label="Réécrire" pending="Claude réécrit…" className="text-sm text-link hover:underline disabled:opacity-60" />
              </form>
            </details>
          ) : (
            <form action={summarizeDashboard} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="zone" value={view.zone} />
              <input type="hidden" name="theme" value={theme} />
              <SubmitButton label="Résumer ce relevé" pending="Claude rédige le brief…" className={quietBtn} />
              <CostHint cost={{ kind: "resume" }} />
              <span className="text-sm text-muted">Un brief de deux minutes : ce qui monte, ce qui est nouveau, ce qui retombe.</span>
            </form>
          )}
          {summaryFailed && <p className="text-sm text-warn">Le résumé n&apos;a pas pu être rédigé (Claude indisponible ?). Réessaie dans un instant.</p>}
        </section>
      )}

      {snap && view.topics.length === 0 && <p className="text-muted">Aucun sujet pour ce thème dans le dernier relevé.</p>}
      {view.hiddenCount > 0 && (
        <p className="text-xs text-muted">
          {view.hiddenCount} sujet{view.hiddenCount > 1 ? "s" : ""} masqué{view.hiddenCount > 1 ? "s" : ""} ·{" "}
          <Link href="/reglages#lecture" className="text-link hover:underline">
            gérer
          </Link>
        </p>
      )}
      {view.topics.length > 0 && (
        <div className="space-y-8">
          <ol className="grid gap-5 lg:grid-cols-3" aria-label="À la une">
            {view.topics.slice(0, 3).map((t, i) => (
              <HeroCard key={t.key} t={t} rank={i + 1} back={`/tendances?zone=${view.zone}&theme=${theme}`} zones={zones} />
            ))}
          </ol>
          {view.topics.length > 3 && (
            <ol start={4} className="divide-y divide-line border-y border-line" aria-label="Autres sujets">
              {view.topics.slice(3).map((t, i) => (
                <TopicRow key={t.key} t={t} rank={i + 4} back={`/tendances?zone=${view.zone}&theme=${theme}`} zones={zones} />
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
