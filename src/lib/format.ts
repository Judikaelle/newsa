const SOURCE_LABELS: Readonly<Record<string, string>> = {
  reddit: "Reddit",
  x: "X",
  youtube: "YouTube",
  tiktok: "TikTok",
  instagram: "Instagram",
  hackernews: "Hacker News",
  bluesky: "Bluesky",
  truthsocial: "Truth Social",
  grounding: "Web",
  web: "Web",
  xiaohongshu: "Xiaohongshu",
  github: "GitHub",
  threads: "Threads",
  pinterest: "Pinterest",
  digg: "Digg",
  arxiv: "arXiv",
  techmeme: "Techmeme",
  trustpilot: "Trustpilot",
  amazon: "Amazon",
  meta_ads: "Meta Ads",
  jobs: "Offres d'emploi",
  linkedin: "LinkedIn",
  dripstack: "DripStack",
  telegram: "Telegram",
  devto: "DEV",
  v2ex: "V2EX",
  juejin: "Juejin",
  perplexity: "Perplexity",
  polymarket: "Polymarket",
  stocktwits: "StockTwits",
  yahoo_finance: "Yahoo Finance",
  patents: "Brevets",
  corpus: "Fichiers locaux",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source.charAt(0).toUpperCase() + source.slice(1);
}

const ENGAGEMENT_LABELS: Readonly<Record<string, string>> = {
  score: "votes",
  points: "points",
  num_comments: "commentaires",
  comments: "commentaires",
  likes: "likes",
  reposts: "reposts",
  replies: "réponses",
  views: "vues",
  stars: "étoiles",
  ratings: "avis",
  postCount: "posts",
  uniqueAuthors: "auteurs",
  volume: "volume",
  open_roles: "postes ouverts",
};

const nf = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });

export function formatCount(n: number): string {
  return nf.format(n);
}

/** Les deux ou trois compteurs les plus parlants d'un objet d'engagement natif. */
export function engagementParts(engagement: Readonly<Record<string, unknown>>, max = 3): string[] {
  return Object.entries(engagement)
    .filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1]) && e[1] > 0)
    .filter(([k]) => !/rank|ratio|rating$|score_|velocity/i.test(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([k, v]) => `${formatCount(v)} ${ENGAGEMENT_LABELS[k] ?? k.replace(/_/g, " ")}`);
}

const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(iso: string | undefined | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dateFmt.format(d);
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dateTimeFmt.format(d);
}

export function relativeTime(iso: string, now: Date = new Date()): string {
  const diff = (new Date(iso).getTime() - now.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function truncate(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** « 1 réaction », « 12 réactions ». */
export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("fr-FR")} ${Math.abs(n) >= 2 ? many : one}`;
}
