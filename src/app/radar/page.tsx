import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { RadarList, type RadarRow } from "@/components/radar-list";
import { config } from "@/lib/config";
import { costInfo } from "@/lib/costs";
import { detectHardware, localModels, pcBadges, type Hardware, type LocalModel } from "@/lib/local-ai";
import { discussionIndex, discussionsFor } from "@/lib/radar-discussions";
import { favoriteUrls, listFavorites, markSeen, saveStars, starGrowth, withStarPoint, type RadarFavorite } from "@/lib/radar-store";
import { relativeTime } from "@/lib/format";
import { firstParams } from "@/lib/params";
import {
  GITHUB_LANGUAGES,
  GITHUB_MODES,
  GITHUB_PERIODS,
  FLATHUB_VIEWS,
  HF_KINDS,
  HF_PERIODS,
  HF_TASKS,
  LOBSTERS_PERIODS,
  OLLAMA_VIEWS,
  PAPER_PERIODS,
  JDH_TAGS,
  LOBSTERS_TAGS,
  PH_CATEGORIES,
  PH_PERIODS,
  RADAR_SOURCES,
  STEAM_VIEWS,
  githubStars,
  loadRadar,
  radarKey,
  productHuntToken,
  radarFilters,
  type RadarFilters,
  type RadarSource,
} from "@/lib/radar";

export const metadata: Metadata = { title: "Radar" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PERIOD_LABELS: Record<keyof typeof GITHUB_PERIODS, string> = { jour: "Aujourd'hui", semaine: "Cette semaine", mois: "Ce mois-ci", annee: "Cette année" };
const HF_PERIOD_LABELS: Record<keyof typeof HF_PERIODS, string> = { tendance: "Tendance", semaine: "7 jours", mois: "30 jours", tout: "Depuis toujours" };
const FLATHUB_LABELS: Record<keyof typeof FLATHUB_VIEWS, string> = { tendances: "En tendance", populaires: "Les plus installées", nouvelles: "Nouvelles", maj: "Mises à jour" };
const LB_PERIOD_LABELS: Record<keyof typeof LOBSTERS_PERIODS, string> = { maintenant: "À la une", jour: "24 h", semaine: "7 jours", mois: "30 jours", annee: "12 mois" };

const PH_PERIOD_LABELS: Record<keyof typeof PH_PERIODS, string> = { jour: "Aujourd'hui", semaine: "7 jours", mois: "30 jours", annee: "12 mois" };
const PH_PERIOD_TITLE: Record<keyof typeof PH_PERIODS, string> = { jour: "du jour", semaine: "des 7 derniers jours", mois: "des 30 derniers jours", annee: "des 12 derniers mois" };

const tabCls =
  "rounded-lg border border-line px-4 py-1.5 text-sm font-medium text-muted hover:text-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper";
const pillCls = "rounded-full border border-line px-3 py-1 text-sm text-muted hover:text-ink aria-[current=page]:border-signal aria-[current=page]:text-ink";

/** Onglet : une source, ou « ia » qui montre Ollama et Hugging Face côte à côte. */
type Tab = RadarSource | "ia";
const tabOf = (s: RadarSource): Tab => (s === "ollama" || s === "huggingface" ? "ia" : s);
const TABS: ReadonlyArray<{ id: Tab; label: string; hint: string }> = RADAR_SOURCES.flatMap((s): Array<{ id: Tab; label: string; hint: string }> =>
  s.id === "huggingface" ? [] : s.id === "ollama" ? [{ id: "ia" as const, label: "Modèles IA", hint: "Ollama et Hugging Face côte à côte" }] : [s],
);

/** Lien vers la même page avec un paramètre changé (et sans « frais »). */
function hrefWith(tab: Tab, f: RadarFilters, change: Record<string, string | null>): string {
  const base: Record<string, string | null> = {
    source: tab,
    periode: f.period,
    classement: f.mode,
    categorie: f.category,
    duree: tab === "ia" ? f.hfPeriod : tab === "papers" ? f.paperPeriod : tab === "lobsters" || tab === "jdh" ? f.lbPeriod : f.phPeriod,
    langage: f.language,
    tag: f.tag,
    vue: tab === "ia" ? f.ollama : tab === "flathub" ? f.flathub : f.steam,
    ...(tab === "ia" ? { type: f.kind, tache: f.task } : {}),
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
  const go = (change: Record<string, string | null>) => hrefWith(tabOf(source), f, change);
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
    case "ollama":
      return <Pills label="Liste" options={Object.entries(OLLAMA_VIEWS)} current={f.ollama} href={(v) => go({ vue: v })} />;
    case "huggingface":
      return (
        <>
          <Pills label="Type" options={Object.entries(HF_KINDS)} current={f.kind} href={(v) => go({ type: v, tache: null })} />
          <Pills label="Classement" options={Object.entries(HF_PERIOD_LABELS)} current={f.hfPeriod} href={(v) => go({ duree: v })} />
          {f.kind === "modeles" && <Pills label="Tâche" options={[[null, "Toutes"], ...Object.entries(HF_TASKS)]} current={f.task} href={(v) => go({ tache: v })} />}
        </>
      );
    case "papers":
      return <Pills label="Les plus votés" options={Object.entries(PAPER_PERIODS)} current={f.paperPeriod} href={(v) => go({ duree: v })} />;
    case "flathub":
      return <Pills label="Liste" options={Object.entries(FLATHUB_LABELS)} current={f.flathub} href={(v) => go({ vue: v })} />;
    case "lobsters":
      return (
        <>
          <Pills label="Meilleurs" options={Object.entries(LB_PERIOD_LABELS)} current={f.tag ? null : f.lbPeriod} href={(v) => go({ duree: v, tag: null })} />
          <Pills label="Sujet" options={[[null, "Tous"], ...LOBSTERS_TAGS.map((t) => [t, t] as [string, string])]} current={f.tag} href={(v) => go({ tag: v, duree: null })} />
        </>
      );
    case "jdh":
      return (
        <>
          <Pills label="Meilleurs" options={Object.entries(LB_PERIOD_LABELS)} current={f.tag ? null : f.lbPeriod} href={(v) => go({ duree: v, tag: null })} />
          <Pills label="Sujet" options={[[null, "Tous"], ...JDH_TAGS.map((t) => [t, t] as [string, string])]} current={f.tag} href={(v) => go({ tag: v, duree: null })} />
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

function RadarHeader() {
  return (
    <header className="max-w-2xl space-y-3">
      <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Radar</h1>
      <p className="text-lg text-muted">
        Les listes brutes de ce qui monte chez les développeurs, en IA et dans le jeu vidéo, sans tri par l&apos;IA. Ces sources nourrissent aussi les thèmes Tech
        et Jeux vidéo des <Link href="/tendances?zone=monde&theme=tech" className="text-link hover:underline">Tendances</Link>.
      </p>
    </header>
  );
}

function SourceTabs({ current, count }: { current: Tab | "favoris"; count: number }) {
  return (
    <nav aria-label="Sources" className="flex flex-wrap gap-2">
      {TABS.map((s) => (
        <Link key={s.id} href={`/radar?source=${s.id}`} aria-current={s.id === current ? "page" : undefined} title={s.hint} className={tabCls}>
          {s.label}
        </Link>
      ))}
      <Link href="/radar?source=favoris" aria-current={current === "favoris" ? "page" : undefined} title="Tes favoris" className={`${tabCls} inline-flex items-center gap-1.5`}>
        <Star aria-hidden="true" className="size-3.5" strokeWidth={2} />À regarder{count ? ` (${count})` : ""}
      </Link>
    </nav>
  );
}

/** Titre de la liste, d'après la source et le filtre choisis. */
function listTitle(source: RadarSource, f: RadarFilters): string {
  switch (source) {
    case "github":
      return f.mode === "tendances"
        ? `Dépôts qui gagnent le plus d'étoiles ${{ jour: "aujourd'hui", semaine: "cette semaine", mois: "ce mois-ci", annee: "ce mois-ci" }[f.period]}${f.language ? ` · ${f.language}` : ""}`
        : `Nouveaux projets ${{ jour: "du jour", semaine: "de la semaine", mois: "du mois", annee: "de l'année" }[f.period]}${f.language ? ` · ${f.language}` : ""}`;
    case "ollama":
      return f.ollama === "nouveaux" ? "Nouveaux modèles dans Ollama" : "Modèles Ollama les plus téléchargés";
    case "huggingface": {
      const what = f.kind === "spaces" ? "Démos (Spaces)" : "Modèles";
      const e = f.kind === "spaces" ? "es" : "s";
      const how = { tendance: "en tendance", semaine: `les plus aimé${e} sur 7 jours`, mois: `les plus aimé${e} sur 30 jours`, tout: `les plus aimé${e} depuis toujours` }[f.hfPeriod];
      return `${what} ${how}${f.kind === "modeles" && f.task ? ` · ${HF_TASKS[f.task]}` : ""}`;
    }
    case "papers":
      return `Articles de recherche les plus votés ${{ jour: "ces derniers jours", semaine: "cette semaine", mois: "ce mois-ci" }[f.paperPeriod]}`;
    case "flathub":
      return `Flathub · ${FLATHUB_LABELS[f.flathub]}`;
    case "producthunt":
      return `Lancements ${PH_PERIOD_TITLE[f.phPeriod]}${f.category ? ` · ${PH_CATEGORIES[f.category]}` : ""}`;
    case "lobsters":
      return f.tag
        ? `Lobsters · ${f.tag}`
        : { maintenant: "À la une de Lobsters", jour: "Meilleurs liens des 24 dernières heures", semaine: "Meilleurs liens de la semaine", mois: "Meilleurs liens du mois", annee: "Meilleurs liens de l'année" }[f.lbPeriod];
    case "jdh":
      return f.tag
        ? `Journal du Hacker · ${f.tag}`
        : { maintenant: "À la une du Journal du Hacker", jour: "Meilleurs liens des 24 dernières heures", semaine: "Meilleurs liens de la semaine", mois: "Meilleurs liens du mois", annee: "Meilleurs liens de l'année" }[f.lbPeriod];
    case "steam":
      return STEAM_VIEWS[f.steam];
  }
}

/** Favoris : relève les étoiles des dépôts GitHub (au plus toutes les 6 heures). */
async function refreshFavorites(favs: RadarFavorite[]): Promise<RadarFavorite[]> {
  if (config().mock) return favs;
  const stale = (f: RadarFavorite) => f.source === "github" && (!f.stars.length || Date.now() - new Date(f.stars.at(-1)!.at).getTime() >= 6 * 3600_000);
  return Promise.all(
    favs.map(async (f) => {
      if (!stale(f)) return f;
      const stars = await githubStars(f.url);
      if (stars === null) return f;
      const points = withStarPoint(f.stars, stars);
      saveStars(f.url, points);
      return { ...f, stars: points };
    }),
  );
}

export default async function RadarPage({ searchParams }: Props) {
  const p = firstParams(await searchParams);
  const showFavorites = p.source === "favoris";
  const source = RADAR_SOURCES.find((s) => s.id === p.source)?.id ?? "github";
  const f = radarFilters(p);
  const favs = favoriteUrls();
  const briefEnabled = config().synthProvider === "claude-code";
  const briefCost = costInfo({ kind: "brief" }).text;

  if (showFavorites) {
    const list = await refreshFavorites(listFavorites());
    const rows: RadarRow[] = list.map((x) => ({
      title: x.title,
      url: x.url,
      description: x.description,
      metric: x.source === "github" && x.stars.length ? `${new Intl.NumberFormat("fr-FR").format(x.stars.at(-1)!.stars)} étoiles` : (x.metric ?? ""),
      chips: [RADAR_SOURCES.find((s) => s.id === x.source)?.label ?? x.source],
      extra: [],
      createdAt: null,
      image: x.image,
      source: x.source,
      isNew: false,
      favorite: true,
      discussions: [],
      growth: x.source === "github" ? { ...starGrowth(x.stars), addedAt: x.addedAt } : null,
    }));
    return (
      <div className="space-y-8">
        <RadarHeader />
        <SourceTabs current="favoris" count={favs.size} />
        <section aria-labelledby="liste" className="max-w-4xl space-y-2">
          <h2 id="liste" className="text-xl font-semibold">
            À regarder
          </h2>
          <RadarList rows={rows} briefCost={briefCost} briefEnabled={briefEnabled} empty="Rien pour l'instant : l'étoile à droite de chaque ligne ajoute un dépôt, un modèle, une app ou un jeu ici." />
          <p className="pt-2 text-xs text-muted">Pour les dépôts GitHub, Newsa relève les étoiles à chaque visite de cet onglet (au plus toutes les 6 heures) et affiche leur progression.</p>
        </section>
      </div>
    );
  }

  const tab: Tab = p.source === "ia" ? "ia" : tabOf(source);
  const shared = { f, favs, briefCost, briefEnabled, refresh: p.frais };
  const pc = tab === "ia" ? { hw: await detectHardware(), locals: localModels() } : null;

  return (
    <div className="space-y-8">
      <RadarHeader />
      <SourceTabs current={tab} count={favs.size} />
      {tab === "ia" ? (
        <>
          <div className="grid gap-x-10 gap-y-12 xl:grid-cols-2">
            <SourceList source="ollama" pc={pc} {...shared} />
            <SourceList source="huggingface" pc={pc} {...shared} />
          </div>
          {pc && (
            <p className="text-xs text-muted">
              Repères « pour ton PC » : {pc.hw.gpu ? `${pc.hw.gpu} (${pc.hw.vramGiB.toLocaleString("fr-FR")} Gio)` : "pas de carte NVIDIA détectée"},{" "}
              {pc.hw.ramGiB.toLocaleString("fr-FR")} Gio de mémoire vive, estimation en Q4 (pour Ollama, la plus grande taille qui tient ; texte et embeddings seulement)
              {pc.locals.length ? ` ; comparés à tes modèles Ollama : ${pc.locals.map((l) => l.name).join(", ")}` : ""}.
            </p>
          )}
        </>
      ) : (
        <SourceList source={source} pc={null} {...shared} />
      )}
    </div>
  );
}

/** Une liste du Radar : filtres, titre, lignes et note de bas. */
async function SourceList({
  source,
  f,
  favs,
  briefCost,
  briefEnabled,
  refresh,
  pc,
}: {
  source: RadarSource;
  f: RadarFilters;
  favs: ReadonlySet<string>;
  briefCost: string | null;
  briefEnabled: boolean;
  refresh: string | undefined;
  pc: { hw: Hardware; locals: LocalModel[] } | null;
}) {
  const [{ items, fetchedAt, error, notice }, talk] = await Promise.all([loadRadar(source, f, refresh === "1" || refresh === source), discussionIndex(source)]);
  const fresh = items.length && !config().mock ? markSeen(radarKey(source, f), items) : new Set<string>();
  const rows: RadarRow[] = items.map((it) => ({
    ...it,
    // Repères « pour ton PC » d'après ta carte graphique et tes modèles Ollama.
    badges: [...(pc ? pcBadges({ id: it.title, createdAt: it.createdAt, model: it.model }, pc.hw, pc.locals) : []), ...(it.badges ?? [])],
    source,
    isNew: fresh.has(it.url),
    favorite: favs.has(it.url),
    discussions: discussionsFor(talk, it),
  }));
  const tab = tabOf(source);
  const id = `liste-${source}`;

  return (
    <section aria-labelledby={id} className="min-w-0 max-w-4xl space-y-4">
      <div className="space-y-3">
        <Filters source={source} f={f} />
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id={id} className="text-xl font-semibold">
            {tab === "ia" && <span className="text-muted">{source === "ollama" ? "Ollama" : "Hugging Face"} · </span>}
            {listTitle(source, f)}
          </h2>
          <span className="text-sm text-muted">
            {fetchedAt && <>Mis à jour {relativeTime(fetchedAt)} · </>}
            <Link href={`${hrefWith(tab, f, {})}&frais=${tab === "ia" ? source : "1"}`} className="text-link hover:underline" prefetch={false}>
              Actualiser
            </Link>
          </span>
        </div>
        {notice && <p className="text-sm text-warn">{notice}</p>}
        {error && <p className="text-sm text-warn">{items.length ? `Liste précédente affichée : ${error}.` : `Liste indisponible : ${error}.`}</p>}
        {(items.length > 0 || !error) && <RadarList rows={rows} briefCost={briefCost} briefEnabled={briefEnabled} empty="Rien pour ce filtre." />}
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
              ? "Classement « tendance » de Hugging Face (j'aime récents, pondérés). "
              : f.hfPeriod === "tout"
                ? "Classés par j'aime cumulés depuis la création. "
                : `Classés par j'aime gagnés sur les ${f.hfPeriod === "semaine" ? "7" : "30"} derniers jours ; le chiffre affiché reste le total. `)}
          {source === "ollama" && "Bibliothèque officielle d'Ollama ; la date est celle de la dernière mise à jour du modèle. "}
          {source === "papers" && "Daily Papers de Hugging Face : articles de recherche proposés et votés chaque jour par la communauté, jusqu'à 30. "}
          {source === "flathub" && "Flathub : la boutique d'applications Linux (Flatpak) utilisée par Bazzite. "}
          {source === "lobsters" && "Lobsters : communauté de développeurs sur invitation, plus pointue que Hacker News."}
          {source === "jdh" && "Journal du Hacker : liens francophones sur la tech et le libre, votés par la communauté."}
          {" "}Listes gardées 30 minutes.
        </p>
      </div>
    </section>
  );
}
