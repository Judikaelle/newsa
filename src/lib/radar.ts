import { config } from "./config";
import { isoWeek } from "./dashboard/week";
import { decodeEntities } from "./presse/rss";

/**
 * Radar : les listes brutes de GitHub, Ollama, Daily Papers, Product Hunt, Flathub, Lobsters, Journal du Hacker et Steam,
 * sans fusion ni IA. Appels publics et gratuits, faits à l'ouverture de la page et
 * gardés 30 minutes en mémoire.
 */

export type RadarSource = "github" | "ollama" | "huggingface" | "papers" | "producthunt" | "flathub" | "lobsters" | "jdh" | "steam";

export const RADAR_SOURCES: ReadonlyArray<{ id: RadarSource; label: string; hint: string }> = [
  { id: "github", label: "GitHub", hint: "Dépôts qui gagnent le plus d'étoiles" },
  { id: "ollama", label: "Ollama", hint: "Modèles d'IA à installer en une commande" },
  { id: "huggingface", label: "Hugging Face", hint: "Modèles et démos d'IA en tendance" },
  { id: "papers", label: "Papiers IA", hint: "Articles de recherche en IA votés sur Hugging Face (Daily Papers)" },
  { id: "producthunt", label: "Product Hunt", hint: "Lancements d'applications des derniers jours" },
  { id: "flathub", label: "Flathub", hint: "Applications Linux en tendance, nouvelles, mises à jour" },
  { id: "lobsters", label: "Lobsters", hint: "Les liens qui font discuter les développeurs" },
  { id: "jdh", label: "Journal du Hacker", hint: "Le Lobsters francophone : tech, libre, auto-hébergement" },
  { id: "steam", label: "Steam", hint: "Jeux qui grimpent, plus joués, ventes, sorties" },
];

export const STEAM_VIEWS = {
  grimpe: "Qui grimpent",
  joues: "Les plus joués",
  ventes: "Meilleures ventes",
  nouveautes: "Nouveautés",
  avenir: "À venir",
} as const;
export type SteamView = keyof typeof STEAM_VIEWS;

export const GITHUB_PERIODS = { jour: 1, semaine: 7, mois: 30, annee: 365 } as const;
export type GithubPeriod = keyof typeof GITHUB_PERIODS;
/** « tendances » : étoiles gagnées sur la période (page github.com/trending) ; « nouveaux » : créés sur la période. */
export const GITHUB_MODES = { tendances: "Étoiles gagnées", nouveaux: "Nouveaux projets" } as const;
export type GithubMode = keyof typeof GITHUB_MODES;

/** Hugging Face : tri « tendance », ou j'aime gagnés sur 7 / 30 jours, ou depuis toujours. */
export const HF_PERIODS = { tendance: "trendingScore", semaine: "likes7d", mois: "likes30d", tout: "likes" } as const;
export type HfPeriod = keyof typeof HF_PERIODS;

/** Ollama : la bibliothèque, triée par date ou par téléchargements. */
export const OLLAMA_VIEWS = { nouveaux: "Nouveaux", populaires: "Les plus téléchargés" } as const;
export type OllamaView = keyof typeof OLLAMA_VIEWS;

/** Daily Papers : les articles les plus votés du jour, de la semaine, du mois. */
export const PAPER_PERIODS = { jour: "Aujourd'hui", semaine: "Cette semaine", mois: "Ce mois-ci" } as const;
export type PaperPeriod = keyof typeof PAPER_PERIODS;

/** Flathub : vue → collection de l'API. */
export const FLATHUB_VIEWS = { tendances: "trending", populaires: "popular", nouvelles: "recently-added", maj: "recently-updated" } as const;
export type FlathubView = keyof typeof FLATHUB_VIEWS;

/** Lobsters : « à la une » (maintenant) ou meilleurs liens du jour, de la semaine, du mois, de l'année. */
export const LOBSTERS_PERIODS = { maintenant: null, jour: "1d", semaine: "1w", mois: "1m", annee: "1y" } as const;
export type LobstersPeriod = keyof typeof LOBSTERS_PERIODS;

export const PH_PERIODS = { jour: 1, semaine: 7, mois: 30, annee: 365 } as const;
export type PhPeriod = keyof typeof PH_PERIODS;

export const PH_CATEGORIES: Readonly<Record<string, string>> = {
  "artificial-intelligence": "IA",
  "developer-tools": "Outils dev",
  productivity: "Productivité",
  "design-tools": "Design",
  marketing: "Marketing",
  finance: "Finance",
  games: "Jeux",
  "health-fitness": "Santé",
  education: "Éducation",
  "open-source": "Open source",
  "no-code": "No-code",
};
export const GITHUB_LANGUAGES = ["Python", "TypeScript", "JavaScript", "Rust", "Go", "C++", "C", "Java", "Kotlin", "Swift", "C#", "Zig"] as const;

export const HF_KINDS = { modeles: "Modèles", spaces: "Démos (Spaces)" } as const;
export type HfKind = keyof typeof HF_KINDS;
export const HF_TASKS: Readonly<Record<string, string>> = {
  "text-generation": "Texte (LLM)",
  "image-text-to-text": "Vision et texte",
  "text-to-image": "Génération d'images",
  "image-to-image": "Retouche d'images",
  "text-to-video": "Vidéo",
  "text-to-speech": "Synthèse vocale",
  "automatic-speech-recognition": "Transcription",
  "feature-extraction": "Embeddings",
};

/** Journal du Hacker : même logiciel que Lobsters, étiquettes en français. */
export const JDH_TAGS = ["intelligence artificielle", "dev", "sysadmin", "auto-hébergement", "sécurité", "linux", "programmation", "open source", "jeux", "matériel", "libertés individuelles"] as const;
export const LOBSTERS_TAGS = ["ai", "programming", "security", "linux", "rust", "python", "web", "devops", "hardware", "release", "privacy"] as const;

export interface RadarItem {
  readonly title: string;
  readonly url: string;
  readonly description: string | null;
  /** Chiffre principal, déjà formulé (« 4 780 étoiles »). */
  readonly metric: string;
  /** Petites étiquettes : langage, tâche, tags… */
  readonly chips: readonly string[];
  /** Détails secondaires (« 618 forks », « 3 488 téléchargements »). */
  readonly extra: readonly string[];
  readonly createdAt: string | null;
  /** Lien vers la discussion, s'il diffère du lien principal. */
  readonly discussionUrl?: string | null;
  readonly image?: string | null;
  /** Repères colorés : compatibilité Linux (Steam), éditeur vérifié (Flathub), adapté à ton PC (Ollama)… */
  readonly badges?: readonly RadarBadge[];
  /** Ollama : de quoi juger si le modèle tourne sur ton PC (une entrée par taille proposée). */
  readonly model?: {
    readonly params: number | null;
    readonly moe: boolean;
    readonly task: string | null;
    readonly sizes?: ReadonlyArray<{ readonly label: string; readonly params: number }>;
  } | null;
}

export interface RadarBadge {
  readonly text: string;
  readonly tone: "ok" | "warn" | "muted";
  readonly title?: string;
}

export interface RadarFilters {
  readonly period: GithubPeriod;
  readonly mode: GithubMode;
  readonly category: string | null;
  readonly phPeriod: PhPeriod;
  readonly paperPeriod: PaperPeriod;
  readonly hfPeriod: HfPeriod;
  readonly kind: HfKind;
  readonly task: string | null;
  readonly lbPeriod: LobstersPeriod;
  readonly language: string | null;
  readonly tag: string | null;
  readonly steam: SteamView;
  readonly ollama: OllamaView;
  readonly flathub: FlathubView;
}

const has = <T extends object>(o: T, k: string | undefined): k is Extract<keyof T, string> => typeof k === "string" && Object.hasOwn(o, k);

/** Filtres lus dans l'URL, ramenés à des valeurs connues. Pure, testée. */
export function radarFilters(p: Partial<Record<string, string>>): RadarFilters {
  return {
    // La page Trending de GitHub s'arrête au mois : l'année n'existe qu'en « nouveaux projets ».
    period: has(GITHUB_PERIODS, p.periode) && !(p.periode === "annee" && p.classement !== "nouveaux") ? p.periode : p.periode === "annee" ? "mois" : "semaine",
    mode: has(GITHUB_MODES, p.classement) ? p.classement : "tendances",
    category: has(PH_CATEGORIES, p.categorie) ? p.categorie : null,
    phPeriod: has(PH_PERIODS, p.duree) ? p.duree : "semaine",
    paperPeriod: has(PAPER_PERIODS, p.duree) ? p.duree : "jour",
    hfPeriod: has(HF_PERIODS, p.duree) ? p.duree : "tendance",
    kind: has(HF_KINDS, p.type) ? p.type : "modeles",
    task: has(HF_TASKS, p.tache) ? p.tache : null,
    // Un sujet Lobsters n'a pas de classement par période : le sujet l'emporte.
    lbPeriod: has(LOBSTERS_PERIODS, p.duree) && !p.tag ? p.duree : "maintenant",
    language: GITHUB_LANGUAGES.find((l) => l.toLowerCase() === p.langage?.toLowerCase()) ?? null,
    tag: [...LOBSTERS_TAGS, ...JDH_TAGS].find((t) => t === p.tag) ?? null,
    steam: has(STEAM_VIEWS, p.vue) ? p.vue : "grimpe",
    ollama: has(OLLAMA_VIEWS, p.vue) ? p.vue : "nouveaux",
    flathub: has(FLATHUB_VIEWS, p.vue) ? p.vue : "tendances",
  };
}

const nf = new Intl.NumberFormat("fr-FR");
const plural = (n: number, one: string, many = `${one}s`) => `${nf.format(n)} ${n > 1 ? many : one}`;
const strip = (s: string) => decodeEntities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const UA = "Mozilla/5.0 (X11; Linux x86_64) Newsa/0.1 (veille personnelle)";

async function get(url: string): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": UA } });
  if (res.status === 403 || res.status === 429) throw new Error("limite de requêtes atteinte, réessaie dans quelques minutes");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

// --- GitHub ---------------------------------------------------------------------------

interface GhRepo {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  language?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  created_at?: string;
  topics?: string[];
  owner?: { avatar_url?: string };
}

export function githubQuery(f: Pick<RadarFilters, "period" | "language">, now: Date = new Date()): string {
  const since = new Date(now.getTime() - GITHUB_PERIODS[f.period] * 86_400_000).toISOString().slice(0, 10);
  const q = [`created:>${since}`, ...(f.language ? [`language:"${f.language}"`] : [])].join(" ");
  return `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=30`;
}

export function parseGithubRepos(data: { items?: GhRepo[] }): RadarItem[] {
  return (data.items ?? [])
    .filter((r) => r.full_name && r.html_url)
    .map((r) => ({
      title: r.full_name!,
      url: r.html_url!,
      description: r.description?.trim() || null,
      metric: plural(r.stargazers_count ?? 0, "étoile"),
      chips: [...(r.language ? [r.language] : []), ...(r.topics ?? []).slice(0, 3)],
      extra: [plural(r.forks_count ?? 0, "fork")],
      createdAt: r.created_at ?? null,
      image: r.owner?.avatar_url ?? null,
    }));
}

const TRENDING_SINCE: Readonly<Record<GithubPeriod, string>> = { jour: "daily", semaine: "weekly", mois: "monthly", annee: "monthly" };
const GAINED_LABEL: Readonly<Record<GithubPeriod, string>> = { jour: "aujourd'hui", semaine: "cette semaine", mois: "ce mois-ci", annee: "ce mois-ci" };

export function githubTrendingUrl(f: Pick<RadarFilters, "period" | "language">): string {
  const lang = f.language ? `/${encodeURIComponent(f.language.toLowerCase())}` : "";
  return `https://github.com/trending${lang}?since=${TRENDING_SINCE[f.period]}`;
}

const int = (s: string | undefined) => (s ? Number(s.replace(/[^\d]/g, "")) || 0 : 0);

/**
 * Page github.com/trending (pas d'API) : dépôts et étoiles gagnées sur la période,
 * classés par gain. Inspiré de Github Hub. Pure, testée.
 */
export function parseGithubTrending(page: string, period: GithubPeriod): RadarItem[] {
  const items: Array<RadarItem & { gained: number }> = [];
  for (const a of page.split('<article class="Box-row">').slice(1)) {
    const name = a.match(/<h2[^>]*>\s*<a[^>]*href="\/([^"]+)"/)?.[1];
    if (!name) continue;
    const desc = a.match(/<p class="col-9[^"]*">\s*([\s\S]*?)\s*<\/p>/)?.[1];
    const lang = a.match(/itemprop="programmingLanguage">([^<]+)</)?.[1]?.trim();
    const stars = int(a.match(/\/stargazers"[^>]*>[\s\S]*?<\/svg>\s*([\d,]+)/)?.[1]);
    const forks = int(a.match(/\/forks"[^>]*>[\s\S]*?<\/svg>\s*([\d,]+)/)?.[1]);
    const gained = int(a.match(/([\d,]+) stars? (?:today|this week|this month)/)?.[1]);
    const avatar = a.match(/<img[^>]*src="(https:\/\/avatars\.githubusercontent\.com\/[^"]+)"/)?.[1];
    items.push({
      title: name,
      url: `https://github.com/${name}`,
      description: desc ? strip(desc) || null : null,
      metric: `+${plural(gained, "étoile")} ${GAINED_LABEL[period]}`,
      chips: lang ? [lang] : [],
      extra: [`${plural(stars, "étoile")} au total`, plural(forks, "fork")],
      createdAt: null,
      image: avatar ? decodeEntities(avatar) : null,
      gained,
    });
  }
  return items.sort((x, y) => y.gained - x.gained).map(({ gained: _g, ...it }) => it);
}

async function githubList(f: RadarFilters): Promise<{ items: RadarItem[]; notice?: string }> {
  if (f.mode === "tendances") {
    try {
      const items = parseGithubTrending(await (await get(githubTrendingUrl(f))).text(), f.period);
      if (items.length) return { items };
    } catch {
      /* page indisponible ou modifiée : repli sur l'API */
    }
    const items = parseGithubRepos((await (await get(githubQuery(f))).json()) as { items?: GhRepo[] });
    return { items, notice: "La page Trending de GitHub n'a pas répondu : voici les nouveaux projets de la période (étoiles totales)." };
  }
  return { items: parseGithubRepos((await (await get(githubQuery(f))).json()) as { items?: GhRepo[] }) };
}

// --- Ollama -------------------------------------------------------------------------------

/** « 8b » → 8 milliards, « 8x7b » → 56 milliards (MoE), « e4b » → 4 milliards, « 335m » → 335 millions. Pure, testée. */
export function ollamaSize(label: string): { params: number; moe: boolean } | null {
  const m = label.trim().toLowerCase().match(/^(?:(\d+)x)?e?([\d.]+)([mb])$/);
  if (!m) return null;
  return { params: Number(m[1] ?? 1) * Number(m[2]) * (m[3] === "b" ? 1e9 : 1e6), moe: Boolean(m[1]) };
}

/** « 1,437 » → « 1 437 », « 112.5M » → « 112,5 M ». */
const pulls = (s: string) => (/^[\d,]+$/.test(s) ? nf.format(Number(s.replace(/,/g, ""))) : s.replace(".", ",").replace(/([KMB])$/, " $1"));

/** Page de la bibliothèque Ollama (pas d'API publique pour la liste). Pure, testée. */
// 100 : les nouveautés bougent vite (Qwen4 était 45e deux jours après sa sortie).
export function parseOllamaLibrary(page: string, limit = 100): RadarItem[] {
  const out: RadarItem[] = [];
  for (const b of page.split('<a href="/library/').slice(1)) {
    const name = b.match(/^([\w.-]+)"/)?.[1];
    if (!name || out.some((i) => i.title === name)) continue;
    const description = strip(b.match(/<p class="max-w-lg[^"]*">([\s\S]*?)<\/p>/)?.[1] ?? "") || null;
    const caps = [...b.matchAll(/bg-indigo-50[^>]*>([^<]+)</g)].map((m) => m[1]!.trim());
    const labels = [...b.matchAll(/bg-\[#ddf4ff\][^>]*>([^<]+)</g)].map((m) => m[1]!.trim());
    const sizes = labels.flatMap((label) => {
      const sz = ollamaSize(label);
      return sz ? [{ label, params: sz.params, moe: sz.moe }] : [];
    });
    const count = b.match(/<span\s*>([\d.,]+[KMB]?)<\/span>\s*<span class="hidden sm:flex">&nbsp;Pulls/)?.[1];
    const updated = b.match(/title="([A-Z][a-z]{2} \d{1,2}, \d{4}[^"]*)"/)?.[1];
    const date = updated ? new Date(updated) : null;
    const moe = sizes.some((x) => x.moe) || /mixture[- ]of[- ]experts|\bMoE\b/i.test(description ?? "") || /a\d+(\.\d+)?b/i.test(name);
    out.push({
      title: name,
      url: `https://ollama.com/library/${name}`,
      description,
      metric: count ? `${pulls(count)} téléchargements` : "",
      chips: caps,
      extra: labels.length ? [labels.join(" · ")] : [],
      createdAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      // Toujours renseigné, même sans taille : le repère « Installé chez toi » en dépend.
      model: {
        params: sizes.length ? Math.max(...sizes.map((x) => x.params)) : null,
        moe,
        task: caps.includes("embedding") ? "feature-extraction" : "text-generation",
        sizes: sizes.map(({ label, params }) => ({ label, params })),
      },
    });
    if (out.length >= limit) break;
  }
  return out;
}

// --- Hugging Face ---------------------------------------------------------------------

interface HfEntry {
  id?: string;
  likes?: number;
  downloads?: number;
  trendingScore?: number;
  pipeline_tag?: string;
  library_name?: string;
  sdk?: string;
  createdAt?: string;
  safetensors?: { total?: number } | null;
  gguf?: { total?: number } | null;
  tags?: string[];
}

/** 26 388 646 440 → « 26B », 1,1e12 → « 1,1T », 350e6 → « 350M ». Pure, testée. */
export function paramSize(n: number | undefined | null): string | null {
  if (!n || n <= 0) return null;
  const fmt = (v: number, unit: string) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: v < 10 ? 1 : 0 }).format(v)}${unit}`;
  if (n >= 1e12) return fmt(n / 1e12, "T");
  if (n >= 1e9) return fmt(n / 1e9, "B");
  if (n >= 1e6) return fmt(n / 1e6, "M");
  return null;
}

const HF_EXPAND = ["likes", "downloads", "trendingScore", "pipeline_tag", "library_name", "createdAt", "safetensors", "gguf", "tags"]
  .map((e) => `&expand[]=${e}`)
  .join("");

export function huggingFaceQuery(f: Pick<RadarFilters, "kind" | "task" | "hfPeriod">): string {
  const sort = HF_PERIODS[f.hfPeriod];
  if (f.kind === "spaces") return `https://huggingface.co/api/spaces?sort=${sort}&limit=30`;
  return `https://huggingface.co/api/models?sort=${sort}&limit=30${f.task ? `&pipeline_tag=${encodeURIComponent(f.task)}` : ""}${HF_EXPAND}`;
}

export function parseHuggingFace(data: HfEntry[], kind: HfKind): RadarItem[] {
  return (Array.isArray(data) ? data : [])
    .filter((m) => m.id)
    .map((m) => {
      const size = paramSize(m.safetensors?.total ?? m.gguf?.total);
      const gguf = !!m.gguf || m.library_name === "gguf" || (m.tags ?? []).includes("gguf");
      return {
      title: m.id!,
      url: `https://huggingface.co/${kind === "spaces" ? "spaces/" : ""}${m.id}`,
      description: null,
      metric: plural(m.likes ?? 0, "j'aime", "j'aime"),
      chips: kind === "spaces"
        ? (m.sdk ? [m.sdk] : [])
        : [...(size ? [size] : []), ...(m.pipeline_tag ? [HF_TASKS[m.pipeline_tag] ?? m.pipeline_tag] : []), ...(m.library_name && m.library_name !== "gguf" ? [m.library_name] : [])],
      extra: [
        ...(kind === "modeles" ? [plural(m.downloads ?? 0, "téléchargement")] : []),
        `tendance ${nf.format(m.trendingScore ?? 0)}`,
      ],
      createdAt: m.createdAt ?? null,
      badges: gguf ? [{ text: "GGUF", tone: "ok" as const, title: "Format local : Ollama, llama.cpp, LM Studio" }] : [],
      model:
        kind === "modeles"
          ? {
              params: m.safetensors?.total ?? m.gguf?.total ?? null,
              moe: (m.tags ?? []).includes("moe") || /a\d+(\.\d+)?b/i.test(m.id!),
              task: m.pipeline_tag ?? null,
            }
          : null,
    };
    });
}

const gAvatars = globalThis as unknown as { __newsaHfAvatars?: Map<string, string | null> };
const hfAvatars = () => (gAvatars.__newsaHfAvatars ??= new Map());

/** Avatar d'une organisation ou d'un compte Hugging Face (gardé en mémoire). */
async function hfAvatar(author: string): Promise<string | null> {
  if (hfAvatars().has(author)) return hfAvatars().get(author)!;
  let url: string | null = null;
  for (const kind of ["organizations", "users"]) {
    try {
      const res = await fetch(`https://huggingface.co/api/${kind}/${encodeURIComponent(author)}/avatar`, { signal: AbortSignal.timeout(8_000), headers: { "user-agent": UA } });
      if (!res.ok) continue;
      const u = ((await res.json()) as { avatarUrl?: string }).avatarUrl;
      if (u && /^https:\/\//.test(u)) {
        url = u;
        break;
      }
    } catch {
      /* avatar facultatif */
    }
  }
  hfAvatars().set(author, url);
  return url;
}

async function withHfAvatars(items: RadarItem[]): Promise<RadarItem[]> {
  const authors = [...new Set(items.map((i) => i.title.split("/")[0]!))];
  const urls = await pooled(authors, 8, hfAvatar);
  const byAuthor = new Map(authors.map((a, i) => [a, urls[i] ?? null]));
  return items.map((i) => ({ ...i, image: byAuthor.get(i.title.split("/")[0]!) ?? null }));
}

// --- Daily Papers (Hugging Face) -----------------------------------------------------------

interface DailyPaper {
  paper?: { id?: string; title?: string; summary?: string; upvotes?: number; publishedAt?: string };
  title?: string;
  summary?: string;
  thumbnail?: string;
  numComments?: number;
  publishedAt?: string;
}

/** Sans date : les derniers jours ; sinon la semaine ou le mois en cours. Pure, testée. */
export function papersQuery(period: PaperPeriod, now: Date = new Date()): string {
  const base = "https://huggingface.co/api/daily_papers?limit=100";
  if (period === "semaine") return `${base}&week=${isoWeek(now)}`;
  if (period === "mois") return `${base}&month=${now.toISOString().slice(0, 7)}`;
  return base;
}

export function parsePapers(data: DailyPaper[], limit = 30): RadarItem[] {
  return (Array.isArray(data) ? data : [])
    .filter((d) => d.paper?.id && (d.title ?? d.paper.title))
    .sort((a, b) => (b.paper!.upvotes ?? 0) - (a.paper!.upvotes ?? 0))
    .slice(0, limit)
    .map((d) => {
      const summary = (d.summary ?? d.paper!.summary ?? "").replace(/\s+/g, " ").trim();
      return {
        title: (d.title ?? d.paper!.title)!.replace(/\s+/g, " ").trim(),
        url: `https://huggingface.co/papers/${d.paper!.id}`,
        description: summary ? (summary.length > 280 ? `${summary.slice(0, 279)}…` : summary) : null,
        metric: plural(d.paper!.upvotes ?? 0, "vote"),
        chips: [],
        extra: [plural(d.numComments ?? 0, "commentaire"), `arXiv ${d.paper!.id}`],
        createdAt: d.paper!.publishedAt ?? d.publishedAt ?? null,
        image: d.thumbnail ?? null,
      };
    });
}

// --- Flathub --------------------------------------------------------------------------------

interface FlathubHit {
  name?: string;
  summary?: string;
  app_id?: string;
  icon?: string | null;
  main_categories?: string | string[];
  developer_name?: string | null;
  verification_verified?: boolean;
  installs_last_month?: number;
  added_at?: number;
  updated_at?: number;
}

const FLATHUB_CATEGORIES: Readonly<Record<string, string>> = {
  audiovideo: "Audio et vidéo",
  development: "Développement",
  education: "Éducation",
  game: "Jeu",
  graphics: "Graphisme",
  network: "Internet",
  office: "Bureautique",
  science: "Science",
  system: "Système",
  utility: "Utilitaire",
};

export function parseFlathub(hits: FlathubHit[], view: FlathubView): RadarItem[] {
  return (Array.isArray(hits) ? hits : [])
    .filter((h) => h.name && h.app_id)
    .map((h) => {
      const cats = (Array.isArray(h.main_categories) ? h.main_categories : h.main_categories ? [h.main_categories] : []).map((c) => FLATHUB_CATEGORIES[c.toLowerCase()] ?? c);
      const at = view === "nouvelles" ? h.added_at : view === "maj" ? h.updated_at : undefined;
      return {
        title: h.name!,
        url: `https://flathub.org/apps/${h.app_id}`,
        description: h.summary ?? null,
        metric: h.installs_last_month ? `${plural(h.installs_last_month, "installation")} ce mois` : "",
        chips: cats,
        extra: h.developer_name ? [h.developer_name] : [],
        createdAt: at ? new Date(at * 1000).toISOString() : null,
        image: h.icon ?? null,
        badges: h.verification_verified ? [{ text: "Éditeur vérifié", tone: "ok" as const, title: "Flathub a vérifié que l'application est publiée par son auteur" }] : [],
      };
    });
}

// --- Product Hunt -----------------------------------------------------------------------

export function parseProductHuntFeed(xml: string, now: Date = new Date(), days = 7): RadarItem[] {
  const out: RadarItem[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)) {
    const block = m[1] ?? "";
    const title = strip(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "");
    const url = block.match(/<link[^>]*href="(https:\/\/www\.producthunt\.com\/[^"]+)"/i)?.[1];
    const published = block.match(/<published>([^<]+)<\/published>/i)?.[1] ?? "";
    const t = new Date(published).getTime();
    if (!title || !url || Number.isNaN(t) || now.getTime() - t > days * 86_400_000) continue;
    const pitch = strip(strip(block.match(/<content[^>]*>([\s\S]*?)<\/content>/i)?.[1] ?? "")).replace(/\s*Discussion\s*\|\s*Link\s*$/, "");
    const maker = strip(block.match(/<author>\s*<name>([\s\S]*?)<\/name>/i)?.[1] ?? "");
    out.push({ title, url, description: pitch || null, metric: "", chips: [], extra: maker ? [`par ${maker}`] : [], createdAt: new Date(t).toISOString() });
  }
  // Le flux n'est pas trié : les plus récents d'abord.
  return out.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

/** Jeton développeur Product Hunt (facultatif) : votes et icônes. Jamais journalisé. */
export function productHuntToken(): string | null {
  return process.env.PRODUCTHUNT_TOKEN?.trim() || null;
}

interface PhNode {
  name?: string;
  tagline?: string;
  url?: string;
  votesCount?: number;
  commentsCount?: number;
  createdAt?: string;
  thumbnail?: { url?: string } | null;
  topics?: { edges?: Array<{ node?: { name?: string } }> };
}

const PH_QUERY = `query($postedAfter: DateTime!, $topic: String, $cursor: String, $order: PostsOrder) {
  posts(first: 20, order: $order, postedAfter: $postedAfter, topic: $topic, after: $cursor) {
    edges { node { name tagline url votesCount commentsCount createdAt thumbnail { url } topics(first: 3) { edges { node { name } } } } }
    pageInfo { endCursor hasNextPage }
  }
}`;

/** Réponse de l'API Product Hunt : produits classés par votes, avec icône. Pure, testée. */
export function parseProductHuntApi(data: { data?: { posts?: { edges?: Array<{ node?: PhNode }> } | null } }): RadarItem[] {
  return (data.data?.posts?.edges ?? [])
    .map((e) => e.node)
    .filter((n): n is PhNode => !!n?.name && !!n.url)
    .map((n) => ({
      title: n.name!,
      url: n.url!.split("?")[0]!,
      description: n.tagline?.trim() || null,
      // Product Hunt masque les votes le jour du lancement (0 renvoyé) : on n'affiche rien plutôt que « 0 vote ».
      metric: n.votesCount ? plural(n.votesCount, "vote") : "",
      chips: (n.topics?.edges ?? []).flatMap((t) => (t.node?.name ? [t.node.name] : [])),
      extra: [plural(n.commentsCount ?? 0, "commentaire")],
      createdAt: n.createdAt ?? null,
      image: n.thumbnail?.url ?? null,
    }));
}

/** Début de la période : N jours glissants (24 h pour « jour »). Pure, testée. */
export function phPostedAfter(period: PhPeriod, now: Date = new Date()): string {
  return new Date(now.getTime() - PH_PERIODS[period] * 86_400_000).toISOString();
}

/** Deux pages de 20 (le maximum de l'API par page) : jusqu'à 40 produits. */
async function productHuntApi(f: RadarFilters, token: string): Promise<RadarItem[]> {
  const items: RadarItem[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 2; page++) {
    const res = await fetch("https://api.producthunt.com/v2/api/graphql", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${token}`, "user-agent": UA },
      body: JSON.stringify({ query: PH_QUERY, variables: { postedAfter: phPostedAfter(f.phPeriod), topic: f.category, cursor, order: f.phPeriod === "jour" ? "FEATURED_AT" : "VOTES" } }),
    });
    if (res.status === 401) throw new Error("jeton refusé");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { data?: { posts?: { pageInfo?: { endCursor?: string; hasNextPage?: boolean } } | null }; errors?: Array<{ message?: string }> };
    if (data.errors?.length && !items.length) throw new Error(data.errors[0]?.message ?? "erreur de l'API");
    items.push(...parseProductHuntApi(data as Parameters<typeof parseProductHuntApi>[0]));
    const info = data.data?.posts?.pageInfo;
    if (!info?.hasNextPage || !info.endCursor) break;
    cursor = info.endCursor;
  }
  return items;
}

async function productHuntList(f: RadarFilters): Promise<{ items: RadarItem[]; notice?: string }> {
  const token = productHuntToken();
  let notice: string | undefined;
  if (token) {
    try {
      const items = await productHuntApi(f, token);
      if (items.length) return { items };
      notice = "L'API Product Hunt n'a rien renvoyé pour ce filtre : voici le flux public (sans votes).";
    } catch (e) {
      notice = `API Product Hunt indisponible (${e instanceof Error ? e.message : e}) : voici le flux public (sans votes).`;
    }
  }
  // Le flux public ne couvre que les derniers lancements : la période ne fait que filtrer.
  const items = parseProductHuntFeed(await (await get(productHuntUrl(f))).text(), new Date(), PH_PERIODS[f.phPeriod]);
  return notice ? { items, notice } : { items };
}

// --- Lobsters ---------------------------------------------------------------------------

interface LobstersStory {
  title?: string;
  url?: string;
  comments_url?: string;
  score?: number;
  comment_count?: number;
  tags?: string[];
  created_at?: string;
}

export function lobstersQuery(f: Pick<RadarFilters, "tag" | "lbPeriod">): string {
  const top = LOBSTERS_PERIODS[f.lbPeriod];
  if (top) return `https://lobste.rs/top/${top}`;
  return f.tag ? `https://lobste.rs/t/${f.tag}.json` : "https://lobste.rs/hottest.json";
}

const JDH = "https://www.journalduhacker.net";

export function jdhQuery(f: Pick<RadarFilters, "tag" | "lbPeriod">): string {
  const top = LOBSTERS_PERIODS[f.lbPeriod];
  if (top) return `${JDH}/top/${top}`;
  return f.tag ? `${JDH}/t/${encodeURIComponent(f.tag)}.json` : `${JDH}/hottest.json`;
}

/** Page « top » du Journal du Hacker (version plus ancienne du HTML de Lobsters, sans date). Pure, testée. */
export function parseJdhTop(page: string): RadarItem[] {
  const stories: LobstersStory[] = [];
  for (const b of page.split('<li id="story_').slice(1)) {
    const link = b.match(/<span class="link">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!link) continue;
    const href = decodeEntities(link[1]!);
    const discussion = b.match(/href="(\/s\/[^"]+)"/)?.[1];
    stories.push({
      title: strip(link[2] ?? ""),
      url: href.startsWith("/") ? `${JDH}${href}` : href,
      comments_url: discussion ? `${JDH}${discussion}` : undefined,
      score: Number(b.match(/<div class="score">\s*(\d+)/)?.[1] ?? 0),
      comment_count: Number(b.match(/class="mobile_comments[^"]*"[\s\S]*?<a [^>]*>\s*(\d+)\s*<\/a>/)?.[1] ?? 0),
      tags: [...b.matchAll(/class="tag tag_[^"]*"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1]!.trim()),
    });
  }
  return parseLobstersStories(stories);
}

/** Page « top » de Lobsters (pas de JSON pour les périodes) : mêmes champs que l'API. Pure, testée. */
export function parseLobstersTop(page: string): RadarItem[] {
  const stories: LobstersStory[] = [];
  for (const b of page.split('<li id="story_').slice(1)) {
    const link = b.match(/<a class="u-url" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!link) continue;
    const comments = b.match(/<a href="(\/s\/[^"]+)">\s*(\d+)\s+comments?/);
    const discussion = b.match(/href="(\/s\/[^"]+)"/)?.[1];
    stories.push({
      title: strip(link[2] ?? ""),
      url: decodeEntities(link[1] ?? "").startsWith("/") ? `https://lobste.rs${decodeEntities(link[1]!)}` : decodeEntities(link[1] ?? ""),
      comments_url: discussion ? `https://lobste.rs${discussion}` : undefined,
      score: Number(b.match(/class="upvoter"[^>]*>\s*(\d+)/)?.[1] ?? 0),
      comment_count: Number(comments?.[2] ?? 0),
      tags: [...b.matchAll(/class="tag tag_[^"]*"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1]!.trim()),
      created_at: b.match(/datetime="([^"]+)"/)?.[1]?.replace(" ", "T").concat("Z"),
    });
  }
  return parseLobstersStories(stories);
}

export function parseLobstersStories(data: LobstersStory[]): RadarItem[] {
  return (Array.isArray(data) ? data : [])
    .filter((s) => s.title && (s.url || s.comments_url))
    .map((s) => {
      let domain: string | null = null;
      try {
        domain = s.url ? new URL(s.url).hostname.replace(/^www\./, "") : null;
      } catch {
        /* lien invalide */
      }
      return {
        title: s.title!,
        url: s.url || s.comments_url!,
        description: null,
        metric: plural(s.score ?? 0, "point"),
        chips: s.tags ?? [],
        extra: [plural(s.comment_count ?? 0, "commentaire"), ...(domain ? [domain] : [])],
        createdAt: s.created_at ? new Date(s.created_at).toISOString() : null,
        discussionUrl: s.url && s.comments_url ? s.comments_url : null,
      };
    });
}

// --- Steam ---------------------------------------------------------------------------------

interface SteamRank {
  rank: number;
  appid: number;
  last_week_rank?: number;
  peak_in_game?: number;
}

interface SteamStoreItem {
  id?: number;
  name?: string;
  discount_percent?: number;
  final_price?: number;
  currency?: string;
  header_image?: string;
  linux_available?: boolean;
}

const steamUrl = (id: number) => `https://store.steampowered.com/app/${id}/`;
const isHardware = (name: string) => /^steam (deck|machine|controller|frame)\b/i.test(name);

/** Classement des plus joués, pour « Qui grimpent » ou « Les plus joués ». Pure, testée. */
export function steamRanking(ranks: readonly SteamRank[], view: "grimpe" | "joues", limit = 25): SteamRank[] {
  if (view === "joues") return ranks.slice(0, limit);
  const gain = (r: SteamRank) => (r.last_week_rank ? r.last_week_rank - r.rank : 100);
  return ranks.filter((r) => gain(r) >= 3).sort((a, b) => gain(b) - gain(a)).slice(0, limit);
}

export function steamRankItem(r: SteamRank, name: string): RadarItem {
  const move = !r.last_week_rank ? "nouveau dans le top 100" : r.last_week_rank === r.rank ? "stable" : r.last_week_rank > r.rank ? `+${r.last_week_rank - r.rank} places` : `${r.last_week_rank - r.rank} places`;
  return {
    title: name,
    url: steamUrl(r.appid),
    description: null,
    metric: `${nf.format(r.peak_in_game ?? 0)} joueurs`,
    chips: [`${r.rank}e`, move],
    extra: ["pic quotidien de joueurs simultanés"],
    createdAt: null,
    image: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${r.appid}/header.jpg`,
  };
}

/** Une liste de la vitrine Steam (ventes, nouveautés, à venir), sans matériel ni doublons. Pure, testée. */
export function steamStoreItems(items: readonly SteamStoreItem[], upcoming = false): RadarItem[] {
  const seen = new Set<number>();
  const out: RadarItem[] = [];
  for (const it of items) {
    if (!it.id || !it.name || isHardware(it.name) || seen.has(it.id)) continue;
    seen.add(it.id);
    const price = it.final_price ? new Intl.NumberFormat("fr-FR", { style: "currency", currency: it.currency || "EUR" }).format(it.final_price / 100) : it.final_price === 0 && !upcoming ? "Gratuit" : "";
    out.push({
      title: it.name,
      url: steamUrl(it.id),
      description: null,
      metric: price,
      chips: it.discount_percent ? [`−${it.discount_percent} %`] : [],
      extra: [],
      createdAt: null,
      image: it.header_image ?? null,
    });
  }
  return out;
}

interface SteamInfo {
  readonly name: string;
  readonly linux: boolean;
}

const gNames = globalThis as unknown as { __newsaSteamInfo?: Map<number, SteamInfo | null> };
const steamInfos = () => (gNames.__newsaSteamInfo ??= new Map());

async function steamInfo(appid: number): Promise<SteamInfo | null> {
  if (steamInfos().has(appid)) return steamInfos().get(appid)!;
  try {
    const d = (await (await get(`https://store.steampowered.com/api/appdetails?appids=${appid}&filters=basic,platforms&l=french`)).json()) as Record<
      string,
      { data?: { name?: string; platforms?: { linux?: boolean } } }
    >;
    const data = d[String(appid)]?.data;
    const info = data?.name ? { name: data.name, linux: !!data.platforms?.linux } : null;
    steamInfos().set(appid, info);
    return info;
  } catch {
    return null;
  }
}

// --- ProtonDB : le jeu tourne-t-il sous Linux (Proton) ? --------------------------------

const PROTON_TIERS: Readonly<Record<string, { text: string; tone: RadarBadge["tone"] }>> = {
  native: { text: "Linux natif", tone: "ok" },
  platinum: { text: "Proton : Platine", tone: "ok" },
  gold: { text: "Proton : Or", tone: "ok" },
  silver: { text: "Proton : Argent", tone: "warn" },
  bronze: { text: "Proton : Bronze", tone: "warn" },
  borked: { text: "Proton : ne marche pas", tone: "warn" },
};

interface ProtonSummary {
  tier?: string;
  trendingTier?: string;
  total?: number;
}

/** Repère de compatibilité : natif d'abord, sinon la note ProtonDB. Pure, testée. */
export function linuxBadge(native: boolean, p: ProtonSummary | null): RadarBadge | null {
  if (native) return { text: "Linux natif", tone: "ok", title: "Version Linux officielle" };
  const t = p?.tier ? PROTON_TIERS[p.tier] : undefined;
  if (!t) return p?.total ? null : { text: "ProtonDB : pas de rapport", tone: "muted" };
  const recent = p?.trendingTier && p.trendingTier !== p.tier && PROTON_TIERS[p.trendingTier] ? `, récemment : ${PROTON_TIERS[p.trendingTier]!.text.replace("Proton : ", "")}` : "";
  return { ...t, title: `ProtonDB, ${nf.format(p?.total ?? 0)} rapports${recent}` };
}

const gProton = globalThis as unknown as { __newsaProton?: Map<number, { at: number; summary: ProtonSummary | null }> };
const protonCache = () => (gProton.__newsaProton ??= new Map());

async function protonSummary(appid: number): Promise<ProtonSummary | null> {
  const hit = protonCache().get(appid);
  if (hit && Date.now() - hit.at < 24 * 3600_000) return hit.summary;
  let summary: ProtonSummary | null = null;
  try {
    const res = await fetch(`https://www.protondb.com/api/v1/reports/summaries/${appid}.json`, { signal: AbortSignal.timeout(8_000), headers: { "user-agent": UA } });
    summary = res.ok ? ((await res.json()) as ProtonSummary) : res.status === 404 ? { total: 0 } : null;
  } catch {
    summary = null;
  }
  if (summary) protonCache().set(appid, { at: Date.now(), summary });
  return summary;
}

const appIdOf = (url: string) => Number(url.match(/\/app\/(\d+)\//)?.[1]) || 0;

/** Ajoute à chaque jeu son repère Linux (natif connu, sinon ProtonDB), huit appels à la fois. */
async function withLinuxBadges(items: RadarItem[], native: ReadonlySet<number>): Promise<RadarItem[]> {
  const summaries = await pooled(items, 8, (it) => (native.has(appIdOf(it.url)) ? Promise.resolve(null) : protonSummary(appIdOf(it.url))));
  return items.map((it, i) => {
    const id = appIdOf(it.url);
    const b = native.has(id) ? linuxBadge(true, null) : summaries[i] ? linuxBadge(false, summaries[i]!) : null;
    return { ...it, badges: b ? [b] : [] };
  });
}

/** `fn` sur chaque élément, `n` à la fois (pour ménager la boutique Steam). */
async function pooled<T, R>(list: readonly T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, list.length) }, async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await fn(list[i]!);
      }
    }),
  );
  return out;
}

interface SteamSearchItem {
  name?: string;
  logo?: string;
}

/**
 * Résultats de la recherche de la boutique (50 jeux, nom et vignette), complétés par le
 * prix et la réduction quand la vitrine les connaît. Sans matériel ni doublons. Pure, testée.
 */
export function steamSearchItems(found: readonly SteamSearchItem[], featured: readonly SteamStoreItem[], upcoming = false): RadarItem[] {
  const known = new Map(steamStoreItems(featured, upcoming).map((it) => [it.url, it]));
  const seen = new Set<string>();
  const out: RadarItem[] = [];
  for (const f of found) {
    const id = Number(f.logo?.match(/\/apps\/(\d+)\//)?.[1]);
    if (!id || !f.name || isHardware(f.name)) continue;
    const url = steamUrl(id);
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(known.get(url) ?? { title: f.name, url, description: null, metric: "", chips: [], extra: [], createdAt: null, image: f.logo ?? null });
  }
  return out;
}

async function steamList(view: SteamView): Promise<RadarItem[]> {
  if (view === "grimpe" || view === "joues") {
    const data = (await (await get("https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/")).json()) as { response?: { ranks?: SteamRank[] } };
    const ranks = steamRanking(data.response?.ranks ?? [], view, view === "joues" ? 100 : 25);
    // Un appel par jeu pour son nom et Linux (gardé en mémoire ensuite), huit à la fois.
    const infos = await pooled(ranks, 8, (r) => steamInfo(r.appid));
    const native = new Set(ranks.filter((_, i) => infos[i]?.linux).map((r) => r.appid));
    return withLinuxBadges(ranks.flatMap((r, i) => (infos[i] ? [steamRankItem(r, infos[i]!.name)] : [])), native);
  }
  const featured = (await (await get("https://store.steampowered.com/api/featuredcategories?cc=fr&l=french")).json()) as Record<string, { items?: SteamStoreItem[] }>;
  const native = new Set(
    Object.values(featured)
      .flatMap((c) => (c && typeof c === "object" && Array.isArray(c.items) ? c.items : []))
      .filter((i) => i.linux_available && i.id)
      .map((i) => i.id!),
  );
  if (view === "nouveautes") return withLinuxBadges(steamStoreItems(featured.new_releases?.items ?? []), native);
  const key = view === "ventes" ? "top_sellers" : "coming_soon";
  try {
    const search = (await (
      await get(`https://store.steampowered.com/search/results/?filter=${view === "ventes" ? "topsellers" : "comingsoon"}&json=1&count=50&cc=fr&l=french`)
    ).json()) as { items?: SteamSearchItem[] };
    const items = steamSearchItems(search.items ?? [], featured[key]?.items ?? [], view === "avenir");
    if (items.length) return withLinuxBadges(items, native);
  } catch {
    /* recherche indisponible : la vitrine suffit */
  }
  // Sorties à venir : un prix à 0 veut dire « pas encore fixé », pas « gratuit ».
  return withLinuxBadges(steamStoreItems(featured[key]?.items ?? [], view === "avenir"), native);
}

// --- Chargement avec cache ------------------------------------------------------------

const TTL_MS = 30 * 60_000;
const g = globalThis as unknown as { __newsaRadar?: Map<string, { at: number; items: RadarItem[]; notice?: string }> };
const cache = () => (g.__newsaRadar ??= new Map());

export interface RadarResult {
  readonly items: RadarItem[];
  readonly fetchedAt: string | null;
  readonly error: string | null;
  /** Information sur la liste (repli, limite…). */
  readonly notice?: string;
}

export function productHuntUrl(f: Pick<RadarFilters, "category">): string {
  return f.category ? `https://www.producthunt.com/feed?category=${encodeURIComponent(f.category)}` : "https://www.producthunt.com/feed";
}

async function fetchSource(source: RadarSource, f: RadarFilters): Promise<{ items: RadarItem[]; notice?: string }> {
  switch (source) {
    case "github":
      return githubList(f);
    case "ollama":
      return { items: parseOllamaLibrary(await (await get(`https://ollama.com/library?sort=${f.ollama === "nouveaux" ? "newest" : "popular"}`)).text()) };
    case "huggingface":
      return { items: await withHfAvatars(parseHuggingFace((await (await get(huggingFaceQuery(f))).json()) as HfEntry[], f.kind)) };
    case "papers":
      return { items: parsePapers((await (await get(papersQuery(f.paperPeriod))).json()) as DailyPaper[]) };
    case "flathub": {
      const data = (await (await get(`https://flathub.org/api/v2/collection/${FLATHUB_VIEWS[f.flathub]}?page=1&per_page=40`)).json()) as { hits?: FlathubHit[] };
      return { items: parseFlathub(data.hits ?? [], f.flathub) };
    }
    case "producthunt":
      return productHuntList(f);
    case "lobsters":
      return LOBSTERS_PERIODS[f.lbPeriod]
        ? { items: parseLobstersTop(await (await get(lobstersQuery(f))).text()) }
        : { items: parseLobstersStories((await (await get(lobstersQuery(f))).json()) as LobstersStory[]) };
    case "jdh":
      return LOBSTERS_PERIODS[f.lbPeriod]
        ? { items: parseJdhTop(await (await get(jdhQuery(f))).text()) }
        : { items: parseLobstersStories((await (await get(jdhQuery(f))).json()) as LobstersStory[]) };
    case "steam":
      return { items: await steamList(f.steam) };
  }
}

/** Clé d'une liste : la source et ses seuls filtres utiles. Pure. */
export function radarKey(source: RadarSource, f: RadarFilters): string {
  const relevant = { github: [f.mode, f.period, f.language], ollama: [f.ollama], huggingface: [f.kind, f.task, f.hfPeriod], papers: [f.paperPeriod], producthunt: [f.category, f.phPeriod], flathub: [f.flathub], lobsters: [f.tag, f.lbPeriod], jdh: [f.tag, f.lbPeriod], steam: [f.steam] }[source];
  return JSON.stringify([source, ...relevant]);
}

/** Étoiles actuelles d'un dépôt GitHub (API publique). null si indisponible. */
export async function githubStars(url: string): Promise<number | null> {
  const m = url.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/?$/);
  if (!m) return null;
  try {
    const res = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}`, { signal: AbortSignal.timeout(10_000), headers: { "user-agent": UA, accept: "application/vnd.github+json" } });
    if (!res.ok) return null;
    return ((await res.json()) as { stargazers_count?: number }).stargazers_count ?? null;
  } catch {
    return null;
  }
}

/** Liste d'une source, depuis le cache si elle a moins de 30 minutes. Ne lève jamais. */
export async function loadRadar(source: RadarSource, f: RadarFilters, fresh = false): Promise<RadarResult> {
  const key = radarKey(source, f);
  if (config().mock) return { items: [], fetchedAt: null, error: "mode démo, pas d'appel réseau" };
  const hit = cache().get(key);
  if (hit && !fresh && Date.now() - hit.at < TTL_MS) return { items: hit.items, fetchedAt: new Date(hit.at).toISOString(), error: null, ...(hit.notice ? { notice: hit.notice } : {}) };
  try {
    const { items, notice } = await fetchSource(source, f);
    cache().set(key, { at: Date.now(), items, ...(notice ? { notice } : {}) });
    return { items, fetchedAt: new Date().toISOString(), error: null, ...(notice ? { notice } : {}) };
  } catch (e) {
    const error = e instanceof Error ? (e.name === "TimeoutError" ? "délai dépassé" : e.message) : String(e);
    return hit ? { items: hit.items, fetchedAt: new Date(hit.at).toISOString(), error } : { items: [], fetchedAt: null, error };
  }
}
