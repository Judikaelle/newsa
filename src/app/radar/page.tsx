import type { Metadata } from "next";
import Link from "next/link";
import { RadarThumb } from "@/components/radar-thumb";
import { relativeTime } from "@/lib/format";
import { firstParams } from "@/lib/params";
import {
  GITHUB_LANGUAGES,
  GITHUB_MODES,
  GITHUB_PERIODS,
  HF_PERIODS,
  LOBSTERS_PERIODS,
  HF_KINDS,
  HF_TASKS,
  LOBSTERS_TAGS,
  PH_CATEGORIES,
  PH_PERIODS,
  RADAR_SOURCES,
  STEAM_VIEWS,
  loadRadar,
  productHuntToken,
  radarFilters,
  type RadarFilters,
  type RadarItem,
  type RadarSource,
} from "@/lib/radar";

export const metadata: Metadata = { title: "Radar" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PERIOD_LABELS: Record<keyof typeof GITHUB_PERIODS, string> = { jour: "Aujourd'hui", semaine: "Cette semaine", mois: "Ce mois-ci", annee: "Cette année" };
const HF_PERIOD_LABELS: Record<keyof typeof HF_PERIODS, string> = { tendance: "Tendance", semaine: "7 jours", mois: "30 jours", tout: "Depuis toujours" };
const LB_PERIOD_LABELS: Record<keyof typeof LOBSTERS_PERIODS, string> = { maintenant: "À la une", jour: "24 h", semaine: "7 jours", mois: "30 jours", annee: "12 mois" };

const PH_PERIOD_LABELS: Record<keyof typeof PH_PERIODS, string> = { jour: "Aujourd'hui", semaine: "7 jours", mois: "30 jours", annee: "12 mois" };
const PH_PERIOD_TITLE: Record<keyof typeof PH_PERIODS, string> = { jour: "du jour", semaine: "des 7 derniers jours", mois: "des 30 derniers jours", annee: "des 12 derniers mois" };

const tabCls =
  "rounded-lg border border-line px-4 py-1.5 text-sm font-medium text-muted hover:text-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper";
const pillCls = "rounded-full border border-line px-3 py-1 text-sm text-muted hover:text-ink aria-[current=page]:border-signal aria-[current=page]:text-ink";

/** Lien vers la même page avec un paramètre changé (et sans « frais »). */
function hrefWith(source: RadarSource, f: RadarFilters, change: Record<string, string | null>): string {
  const base: Record<string, string | null> = {
    source,
    periode: f.period,
    classement: f.mode,
    categorie: f.category,
    duree: source === "huggingface" ? f.hfPeriod : source === "lobsters" ? f.lbPeriod : f.phPeriod,
    langage: f.language,
    type: f.kind,
    tache: f.task,
    tag: f.tag,
    vue: f.steam,
  };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) if (v) p.set(k, v);
  return `/radar?${p.toString()}`;
}

function Pills({ label, options, current, href }: { label: string; options: ReadonlyArray<[string | null, string]>; current: string | null; href: (v: string | null) => string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs uppercase tracking-wide text-muted">{label}</span>
      {options.map(([v, l]) => (
        <Link key={v ?? "tous"} href={href(v)} aria-current={v === current ? "page" : undefined} className={pillCls}>
          {l}
        </Link>
      ))}
    </nav>
  );
}

function Filters({ source, f }: { source: RadarSource; f: RadarFilters }) {
  const go = (change: Record<string, string | null>) => hrefWith(source, f, change);
  switch (source) {
    case "github":
      return (
        <>
          <Pills label="Classement" options={Object.entries(GITHUB_MODES)} current={f.mode} href={(v) => go({ classement: v })} />
          <Pills
            label={f.mode === "nouveaux" ? "Créés" : "Période"}
            options={Object.entries(PERIOD_LABELS).filter(([k]) => f.mode === "nouveaux" || k !== "annee")}
            current={f.period}
            href={(v) => go({ periode: v })}
          />
          <Pills label="Langage" options={[[null, "Tous"], ...GITHUB_LANGUAGES.map((l) => [l, l] as [string, string])]} current={f.language} href={(v) => go({ langage: v })} />
        </>
      );
    case "huggingface":
      return (
        <>
          <Pills label="Type" options={Object.entries(HF_KINDS)} current={f.kind} href={(v) => go({ type: v, tache: null })} />
          <Pills label="Classement" options={Object.entries(HF_PERIOD_LABELS)} current={f.hfPeriod} href={(v) => go({ duree: v })} />
          {f.kind === "modeles" && <Pills label="Tâche" options={[[null, "Toutes"], ...Object.entries(HF_TASKS)]} current={f.task} href={(v) => go({ tache: v })} />}
        </>
      );
    case "lobsters":
      return (
        <>
          <Pills label="Meilleurs" options={Object.entries(LB_PERIOD_LABELS)} current={f.tag ? null : f.lbPeriod} href={(v) => go({ duree: v, tag: null })} />
          <Pills label="Sujet" options={[[null, "Tous"], ...LOBSTERS_TAGS.map((t) => [t, t] as [string, string])]} current={f.tag} href={(v) => go({ tag: v, duree: null })} />
        </>
      );
    case "steam":
      return <Pills label="Liste" options={Object.entries(STEAM_VIEWS)} current={f.steam} href={(v) => go({ vue: v })} />;
    case "producthunt":
      return (
        <>
          <Pills label="Période" options={Object.entries(PH_PERIOD_LABELS)} current={f.phPeriod} href={(v) => go({ duree: v })} />
          <Pills label="Catégorie" options={[[null, "Toutes"], ...Object.entries(PH_CATEGORIES)]} current={f.category} href={(v) => go({ categorie: v })} />
        </>
      );
  }
}

/** Titre de la liste, d'après la source et le filtre choisis. */
function listTitle(source: RadarSource, f: RadarFilters): string {
  switch (source) {
    case "github":
      return f.mode === "tendances"
        ? `Dépôts qui gagnent le plus d'étoiles ${{ jour: "aujourd'hui", semaine: "cette semaine", mois: "ce mois-ci", annee: "ce mois-ci" }[f.period]}${f.language ? ` · ${f.language}` : ""}`
        : `Nouveaux projets ${{ jour: "du jour", semaine: "de la semaine", mois: "du mois", annee: "de l'année" }[f.period]}${f.language ? ` · ${f.language}` : ""}`;
    case "huggingface": {
      const what = f.kind === "spaces" ? "Démos (Spaces)" : "Modèles";
      const e = f.kind === "spaces" ? "es" : "s";
      const how = { tendance: "en tendance", semaine: `les plus aimé${e} sur 7 jours`, mois: `les plus aimé${e} sur 30 jours`, tout: `les plus aimé${e} depuis toujours` }[f.hfPeriod];
      return `${what} ${how}${f.kind === "modeles" && f.task ? ` · ${HF_TASKS[f.task]}` : ""}`;
    }
    case "producthunt":
      return `Lancements ${PH_PERIOD_TITLE[f.phPeriod]}${f.category ? ` · ${PH_CATEGORIES[f.category]}` : ""}`;
    case "lobsters":
      return f.tag
        ? `Lobsters · ${f.tag}`
        : { maintenant: "À la une de Lobsters", jour: "Meilleurs liens des 24 dernières heures", semaine: "Meilleurs liens de la semaine", mois: "Meilleurs liens du mois", annee: "Meilleurs liens de l'année" }[f.lbPeriod];
    case "steam":
      return STEAM_VIEWS[f.steam];
  }
}

function Row({ item, rank, source }: { item: RadarItem; rank: number; source: RadarSource }) {
  const wide = source === "steam";
  return (
    <li className="flex gap-4 border-b border-line py-4 last:border-b-0">
      <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-sm text-muted">{rank}</span>
      {/* Lobsters : des liens d'articles, pas des produits ; pas de vignette. */}
      {source !== "lobsters" && <RadarThumb src={item.image} name={item.title} wide={wide} />}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink [overflow-wrap:anywhere] hover:text-link hover:underline">
            {item.title}
          </a>
          {item.metric && <span className="shrink-0 text-sm font-medium tabular-nums">{item.metric}</span>}
        </div>
        {item.description && <p className="text-sm text-muted">{item.description}</p>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {item.chips.map((c) => (
            <span key={c} className="rounded-full bg-surface px-2 py-0.5 text-ink">
              {c}
            </span>
          ))}
          {item.extra.map((e) => (
            <span key={e}>{e}</span>
          ))}
          {item.createdAt && <span>{relativeTime(item.createdAt)}</span>}
          {item.discussionUrl && (
            <a href={item.discussionUrl} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
              discussion
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

export default async function RadarPage({ searchParams }: Props) {
  const p = firstParams(await searchParams);
  const source = RADAR_SOURCES.find((s) => s.id === p.source)?.id ?? "github";
  const f = radarFilters(p);
  const { items, fetchedAt, error, notice } = await loadRadar(source, f, p.frais === "1");

  return (
    <div className="space-y-8">
      <header className="max-w-2xl space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Radar</h1>
        <p className="text-lg text-muted">
          Les listes brutes de ce qui monte chez les développeurs, en IA et dans le jeu vidéo, sans tri par l&apos;IA. Ces sources nourrissent aussi les thèmes
          Tech et Jeux vidéo des <Link href="/tendances?zone=monde&theme=tech" className="text-link hover:underline">Tendances</Link>.
        </p>
      </header>

      <nav aria-label="Sources" className="flex flex-wrap gap-2">
        {RADAR_SOURCES.map((s) => (
          <Link key={s.id} href={`/radar?source=${s.id}`} aria-current={s.id === source ? "page" : undefined} title={s.hint} className={tabCls}>
            {s.label}
          </Link>
        ))}
      </nav>

      <div className="space-y-3">
        <Filters source={source} f={f} />
      </div>

      <section aria-labelledby="liste" className="max-w-4xl space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="liste" className="text-xl font-semibold">
            {listTitle(source, f)}
          </h2>
          <span className="text-sm text-muted">
            {fetchedAt && <>Mis à jour {relativeTime(fetchedAt)} · </>}
            <Link href={`${hrefWith(source, f, {})}&frais=1`} className="text-link hover:underline" prefetch={false}>
              Actualiser
            </Link>
          </span>
        </div>
        {notice && <p className="text-sm text-warn">{notice}</p>}
        {error && <p className="text-sm text-warn">{items.length ? `Liste précédente affichée : ${error}.` : `Liste indisponible : ${error}.`}</p>}
        {items.length ? (
          <ol>
            {items.map((item, i) => (
              <Row key={item.url} item={item} rank={i + 1} source={source} />
            ))}
          </ol>
        ) : (
          !error && <p className="text-muted">Rien pour ce filtre.</p>
        )}
        <p className="pt-2 text-xs text-muted">
          {source === "github" &&
            (f.mode === "tendances"
              ? "Étoiles gagnées sur la période, d'après la page Trending de GitHub (une quinzaine à vingt-cinq dépôts)."
              : "Dépôts créés sur la période, classés par étoiles totales (API de recherche GitHub).")}
          {source === "producthunt" &&
            (productHuntToken()
              ? f.phPeriod === "jour"
                ? "Lancements mis en avant aujourd'hui. Product Hunt masque les votes pendant le jour du lancement : le classement par votes commence avec « 7 jours »."
                : "Classés par votes (API Product Hunt), jusqu'à 40 produits."
              : "Le flux public de Product Hunt ne donne ni votes ni icônes, et ne couvre que les derniers lancements, du plus récent au plus ancien. Un jeton Product Hunt (gratuit) les ajoute : voir Réglages → Sources.")}
          {source === "steam" &&
            {
              grimpe: "Jeux qui gagnent au moins 3 places parmi les 100 plus joués, d'une semaine sur l'autre (Steam ne publie que ce top 100).",
              joues: "Les 100 jeux les plus joués : pic quotidien de joueurs simultanés. Le premier chargement est plus long (un nom par jeu).",
              ventes: "Les 50 meilleures ventes ; prix et réduction pour les 10 premières seulement.",
              nouveautes: "Les 30 nouveautés mises en avant par la boutique Steam.",
              avenir: "Les 50 sorties à venir les plus attendues ; prix pour les 10 premières seulement.",
            }[f.steam]}
          {source === "huggingface" &&
            (f.hfPeriod === "tendance"
              ? "Classement « tendance » de Hugging Face (j'aime récents, pondérés)."
              : f.hfPeriod === "tout"
                ? "Classés par j'aime cumulés depuis la création."
                : `Classés par j'aime gagnés sur les ${f.hfPeriod === "semaine" ? "7" : "30"} derniers jours ; le chiffre affiché reste le total.`)}
          {source === "lobsters" && "Lobsters : communauté de développeurs sur invitation, plus pointue que Hacker News."}
          {" "}Listes gardées 30 minutes.
        </p>
      </section>
    </div>
  );
}
