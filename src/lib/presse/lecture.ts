import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

/**
 * Mode lecture : le texte d'un article, extrait par Readability (le mode lecture de Firefox)
 * puis converti en Markdown. Le HTML du site n'est jamais affiché tel quel.
 */

export type Reading =
  | {
      readonly ok: true;
      readonly url: string;
      readonly title: string;
      readonly site: string | null;
      readonly byline: string | null;
      readonly published: string | null;
      readonly markdown: string;
      /** Image d'ouverture : la première du texte, sinon celle que le site annonce (og:image). */
      readonly image: { readonly src: string; readonly alt: string; readonly caption: string | null } | null;
      /** Blocs parasites retirés par l'IA (bouton « Nettoyer avec l'IA »). */
      readonly aiCleaned?: boolean;
      /** Article réservé aux abonnés ou texte très court : seul le début est lisible. */
      readonly partial: boolean;
    }
  | { readonly ok: false; readonly url: string; readonly reason: string };

const UA = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
const MAX_BYTES = 4_000_000;
const TTL_MS = 60 * 60_000;

/** Lisible dans Newsa : page d'article http(s), hors agrégateurs et vidéos. Pure, testée. */
export function readableUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return false;
    // Pages vidéo (France 24, BBC, Al Jazeera…) : pas de texte à lire, elles s'ouvrent sur le site.
    if (/\/(videos?|vid%C3%A9os?|vidéos?)\//i.test(u.pathname)) return false;
    return !/(^|\.)(news\.google\.com|youtube\.com|youtu\.be|dailymotion\.com|vimeo\.com)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Le serveur ne va chercher que des pages publiques : pas d'adresse IP, pas de nom local.
 * shortcut: le nom n'est pas résolu avant la requête (un domaine qui pointe vers une adresse privée passerait) ; acceptable tant que le serveur n'écoute que sur 127.0.0.1.
 */
export function publicUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    return /^https?:$/.test(u.protocol) && h.includes(".") && !/^[\d.]+$|^\[|localhost$|\.local$|\.internal$|\.lan$/.test(h) && (!u.port || u.port === "80" || u.port === "443");
  } catch {
    return false;
  }
}

// Conversion du HTML extrait en Markdown : seulement la structure (titres, paragraphes, listes, citations, liens, images).
type El = { tagName?: string; nodeType: number; textContent: string | null; childNodes: ArrayLike<El>; getAttribute?: (n: string) => string | null };

const clean = (s: string) => s.replace(/\s+/g, " ");
const safeLink = (href: string | null | undefined, base: string): string | null => {
  try {
    const u = new URL(href ?? "", base);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

function inline(node: El, base: string): string {
  if (node.nodeType === 3) return clean(node.textContent ?? "");
  const tag = node.tagName?.toLowerCase();
  const inner = () => Array.from(node.childNodes, (c) => inline(c, base)).join("");
  switch (tag) {
    case "br":
      return "  \n";
    case "strong":
    case "b": {
      const t = inner().trim();
      return t ? `**${t}**` : "";
    }
    case "em":
    case "i": {
      const t = inner().trim();
      return t ? `*${t}*` : "";
    }
    case "a": {
      const t = inner().trim();
      const href = safeLink(node.getAttribute?.("href"), base);
      return t && href ? `[${t.replace(/[[\]]/g, "")}](${href})` : t;
    }
    case "img":
    case "script":
    case "style":
    case "svg":
    case "button":
      return "";
    default:
      return inner();
  }
}

function blocks(node: El, base: string, out: string[]): void {
  for (const child of Array.from(node.childNodes)) {
    const tag = child.tagName?.toLowerCase();
    if (child.nodeType === 3) {
      const t = clean(child.textContent ?? "").trim();
      if (t) out.push(t);
      continue;
    }
    if (!tag) continue;
    if (/^h[1-6]$/.test(tag)) {
      const t = inline(child, base).trim();
      if (t) out.push(`${Number(tag[1]) <= 2 ? "##" : "###"} ${t}`);
    } else if (tag === "p") {
      const t = inline(child, base).trim();
      if (t) out.push(t);
    } else if (tag === "ul" || tag === "ol") {
      const items = Array.from(child.childNodes)
        .filter((li) => li.tagName?.toLowerCase() === "li")
        .map((li, i) => `${tag === "ol" ? `${i + 1}.` : "-"} ${inline(li, base).trim()}`)
        .filter((l) => !/^(-|\d+\.)\s*$/.test(l));
      if (items.length) out.push(items.join("\n"));
    } else if (tag === "blockquote") {
      const inner: string[] = [];
      blocks(child, base, inner);
      if (inner.length) out.push(inner.map((b) => `> ${b}`).join("\n>\n"));
    } else if (tag === "img") {
      // Certains sites (DW) laissent un modèle « ${formatId} » dans src : on prend la première vraie adresse.
      const src = [child.getAttribute?.("src"), child.getAttribute?.("data-src"), child.getAttribute?.("srcset")?.split(/\s/)[0]]
        .filter((u) => u && !/\$\{|%7B/i.test(u))
        .map((u) => safeLink(u, base))
        .find(Boolean);
      if (src) out.push(`![${clean(child.getAttribute?.("alt") ?? "").replace(/[[\]]/g, "")}](${src})`);
    } else if (tag === "figcaption") {
      // DW colle le crédit au texte : « …2030sImage: Michael Probst ».
      const t = inline(child, base).trim().replace(/([a-z.)])(Image|Photo):\s/g, "$1 · $2: ");
      if (t) out.push(`*${t}*`);
    } else if (!["script", "style", "svg", "button", "form", "iframe", "noscript"].includes(tag)) {
      blocks(child, base, out);
    }
  }
}

/** HTML d'un article (déjà extrait) → Markdown. `context` retire les lignes parasites. Pure, testée. */
export function htmlToMarkdown(html: string, base: string, context?: { title?: string | null; byline?: string | null }): string {
  const { document } = parseHTML(`<!doctype html><html><body><div id="r">${html}</div></body></html>`);
  const out: string[] = [];
  blocks(document.getElementById("r") as unknown as El, base, out);
  return (context ? withoutClutter(out, context) : out).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Messages du site sur les cookies, JavaScript ou les bloqueurs de publicité : retirés même s'ils sont longs. */
const NOTICE =
  /autoriser les cookies|cookies de mesure|bloquer le chargement|désactiver (votre|le) bloqueur|enable javascript|activez javascript|disable (your )?ad ?blocker|a required part of this site|refusé les cookies|ces cookies contribuent|cookies publicitaires|soutenez notre journal|sign up\b.*newsletter|newsletter\b.*sign up|inscrivez-vous à (notre|la) newsletter|abonnez-vous à (notre|la) newsletter/i;
/** Abonnement : phrases que les sites affichent à la place du texte. */
const PAYWALL = /réservé aux abonnés|article premium|abonnez-vous pour lire|pour lire gratuitement cet article|subscribe to (continue|read)|subscribers only/i;

// Lignes que les sites glissent dans le texte : date, signature, durée de lecture, encarts.
// La date et l'auteur sont déjà dans l'en-tête de la page de lecture.
const CLUTTER = [
  // Pas de \b : en JavaScript il ignore les lettres accentuées (« publié » ne finirait jamais un mot).
  /^(publié|mis à jour|modifié|actualisé|published|updated|posted|last updated)(?=[\s:,]|$)/i,
  /temps de lecture|\b\d+\s*min(ute)?s?\s*(de lecture|read)\b|^lecture\s*:?\s*\d+\s*min/i,
  /^(passer la publicité|publicité|advertisement|sponsored)$/i,
  /^(à lire aussi|a lire aussi|lire aussi|lire la suite|read more|related|sur le même sujet|voir aussi)/i,
  /^article (premium|réservé)|réservé aux abonnés\.?$|^(abonnez-vous|subscribe)\b/i,
  /^((vidéo|texte|photos?|propos recueillis) )?(par|by)(\s|:|$)|\bavec (l['’]\s?)?(afp|reuters|ap)\)?$/i,
  /^(mots-clés|mots clés|tags|sujets associés|keywords|topics)( associés)?\s*:?$/i,
  /^(partager|share|copier le lien|copy link|écouter( cet article)?|listen( to this article)?)$/i,
  /^(image de couverture|crédits?|credits?|photo|illustration)\s*:/i,
  /^\d{1,2}:\d{2}(:\d{2})?(\s*min)?$/i,
  /^(à|a) retrouver dans\b|^(dans l['’]émission|émission)\s*:?$/i,
];
/** Une ligne d'étiquette : « Inside Story », « France Télévisions », « Xinhua via AP ». */
const isLabel = (t: string) => t.split(/\s+/).length <= 4 && !/[.!?:;»"”]$/.test(t) && !/^(#|!\[|-|>|\d+\.)/.test(t);
/** Intertitre d'une ou deux mots avant tout texte : nom de rubrique (« NewsFeed »), pas un vrai intertitre. */
const isLabelHeading = (b: string) => /^#{2,3} /.test(b) && plain(b.replace(/^#+ /, "")).split(" ").length <= 2;
const plain = (t: string) => t.replace(/[*_[\]]|\(https?:[^)]*\)/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Retire les lignes parasites ; seules des lignes courtes sont concernées, jamais un paragraphe. Pure, testée. */
export function withoutClutter(list: readonly string[], context: { title?: string | null; byline?: string | null }): string[] {
  const title = plain(context.title ?? "");
  const byline = plain(context.byline ?? "");
  let paragraphs = 0;
  let afterAuthor = false;
  return list
    .map((b) => b.replace(/^figure caption,\s*/i, "").replace(/\s*(\*\*)+(hide|toggle) caption(\*\*)+\s*$/i, ""))
    .filter((b) => {
      const wasAfterAuthor = afterAuthor;
      afterAuthor = /^((vidéo|texte|photos?) )?(par|by)(\s|:|$)/i.test(plain(b)) && plain(b).length < 80;
      // La photo de l'auteur suit souvent sa signature : seule image qu'on écarte.
      if (/^!\[/.test(b)) return !wasAfterAuthor;
      const t = plain(b);
      if (NOTICE.test(t) && t.length < 400) return false;
      if (t.split(" ").length >= 12) paragraphs++;
      // Liste dont chaque élément n'est qu'un lien (« à lire aussi », menus) ; intertitre qui n'est qu'un lien (article voisin).
      if (/^(-|\d+\.) /.test(b) && b.split("\n").every((l) => /^(-|\d+\.)\s*\[[^\]]*\]\([^)]*\)\s*$/.test(l))) return false;
      if (/^#{1,6} \[[^\]]*\]\([^)]*\)\s*$/.test(b)) return false;
      // Fil d'Ariane qui commence par l'accueil du site.
      if (/^(-|1\.) \[(accueil|home)\]/i.test(b)) return false;
      // Initiales seules (« J.D. »).
      if (/^([a-z]\.\s?){1,4}$/.test(t)) return false;
      // Fil d'Ariane en tête : une liste dont chaque élément est un mot ou deux (« À la une », « Émissions »).
      if (paragraphs < 1 && /^(-|1\.) /.test(b) && b.split("\n").every((l) => plain(l.replace(/^(-|\d+\.)\s*/, "")).split(" ").length <= 3)) return false;
      if (!t || t.length > 160) return Boolean(t);
      if (t === title || (byline && t === byline)) return false;
      if (CLUTTER.some((re) => re.test(t))) return false;
      // Étiquettes de rubrique et crédits : seulement en tête, avant le deuxième vrai paragraphe.
      if (paragraphs < 1 && isLabelHeading(b)) return false;
      // Crédit photo seul sur sa ligne, en tête : « Evaristo Sa/AFP via Getty Images ».
      if (paragraphs < 2 && t.split(" ").length <= 8 && !/[.!?] |[.!?]$/.test(t) && /getty|afp|reuters|associated press|\bap\b|\bvia\b/.test(t)) return false;
      return !(paragraphs < 2 && isLabel(t));
    });
}

/** Page d'article → lecture. Pure, testée (sans réseau). */
/**
 * Sort l'image d'ouverture du texte (si elle précède le deuxième vrai paragraphe), avec sa légende en italique.
 * Pure, testée.
 */
export function splitLeadImage(markdown: string): { image: { src: string; alt: string; caption: string | null } | null; rest: string } {
  const list = markdown.split("\n\n");
  // Première image avant le deuxième vrai paragraphe : souvent juste après le chapô.
  let long = 0;
  const i = list.findIndex((b) => {
    if (/^!\[/.test(b)) return long <= 1;
    if (plain(b).split(" ").length >= 12) long++;
    return long > 1;
  });
  const m = i >= 0 ? list[i]!.match(/^!\[([^\]]*)\]\((https?:\S+)\)$/) : null;
  if (!m) return { image: null, rest: markdown };
  const next = list[i + 1];
  // Légende : en italique, ou qui reprend le début du texte alternatif de l'image (NPR).
  const altStart = plain(m[1]!).split(" ").slice(0, 3).join(" ");
  const italic = next && /^\*[^*].*\*$/.test(next);
  const caption =
    next && next.length < 400 && (italic || (altStart.split(" ").length === 3 && plain(next).startsWith(altStart)))
      ? (italic ? next.slice(1, -1) : next).replace(/\*\*/g, "")
      : null;
  list.splice(i, caption ? 2 : 1);
  return { image: { src: m[2]!, alt: m[1]!, caption }, rest: list.join("\n\n") };
}

/** Même photo en deux tailles (vignette dans le texte, grande pour les réseaux) : même nom de fichier. Pure, testée. */
export function sameImage(a: string, b: string | null): boolean {
  const file = (u: string) => u.split(/[?#]/)[0]!.split("/").pop()?.toLowerCase() ?? "";
  return Boolean(b) && file(a).length > 8 && file(a) === file(b!);
}

export function extractReading(html: string, url: string): Reading {
  const { document } = parseHTML(html);
  // Lue avant Readability, qui modifie la page.
  const ogImage = safeLink(document.querySelector('meta[property="og:image"]')?.getAttribute("content"), url);
  const article = new Readability(document as unknown as Document, { charThreshold: 300 }).parse();
  const full = article?.content ? htmlToMarkdown(article.content, url, { title: article.title, byline: article.byline }) : "";
  const { image, rest: markdown } = splitLeadImage(full);
  const text = article?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  // Après nettoyage, il doit rester un vrai texte (sinon la page n'était qu'une liste de liens).
  if (!article || text.length < 200 || markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "").length < 200) {
    if (PAYWALL.test(html)) return { ok: false, url, reason: "Article réservé aux abonnés : il se lit sur le site." };
    return { ok: false, url, reason: "Newsa n'a pas trouvé le texte de l'article sur cette page." };
  }
  return {
    ok: true,
    url,
    title: clean(article.title ?? "").trim() || url,
    site: article.siteName?.trim() || null,
    byline: article.byline ? clean(article.byline).trim() : null,
    published: article.publishedTime ?? null,
    markdown,
    image: image ? { ...image, src: sameImage(image.src, ogImage) ? ogImage! : image.src } : ogImage ? { src: ogImage, alt: "", caption: null } : null,
    // Un article court mais complet n'est pas « partiel » : seulement une mention d'abonnement, ou presque rien.
    partial: text.length < 700 || PAYWALL.test(text.slice(0, 600)),
  };
}

async function fetchPage(url: string): Promise<{ status: number; html: string; finalUrl: string }> {
  let current = url;
  // Redirections suivies à la main : chaque étape repasse le contrôle d'adresse publique.
  for (let hop = 0; hop < 5; hop++) {
    if (!publicUrl(current)) throw new Error("adresse refusée");
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": UA, "accept-language": "fr-FR,fr;q=0.9,en;q=0.6", accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
      signal: AbortSignal.timeout(15_000),
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      current = new URL(next, current).href;
      continue;
    }
    if (!/html/i.test(res.headers.get("content-type") ?? "html")) throw new Error("ce n'est pas une page web");
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) throw new Error("page trop lourde");
    const charset = (res.headers.get("content-type") ?? "").match(/charset=([\w-]+)/i)?.[1] ?? "utf-8";
    let decoder: TextDecoder;
    try {
      decoder = new TextDecoder(charset);
    } catch {
      decoder = new TextDecoder();
    }
    return { status: res.status, html: decoder.decode(buf), finalUrl: current };
  }
  throw new Error("trop de redirections");
}

const cache = (): Map<string, { at: number; reading: Reading }> => {
  const g = globalThis as { __newsaLecture?: Map<string, { at: number; reading: Reading }> };
  return (g.__newsaLecture ??= new Map());
};

/** Lit un article ; gardé une heure en mémoire. Ne lève jamais. */
export async function readArticle(url: string): Promise<Reading> {
  if (!readableUrl(url) || !publicUrl(url)) return { ok: false, url, reason: "Ce lien ne s'ouvre pas dans Newsa." };
  const hit = cache().get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.reading;
  let reading: Reading;
  try {
    const page = await fetchPage(url);
    reading =
      page.status === 401 || page.status === 402 || page.status === 403
        ? { ok: false, url, reason: "Ce site bloque la lecture en dehors du navigateur (abonnement ou protection anti-robots)." }
        : page.status >= 400
          ? { ok: false, url, reason: `Le site a répondu ${page.status}.` }
          : extractReading(page.html, page.finalUrl);
  } catch (e) {
    reading = { ok: false, url, reason: `Page injoignable : ${(e as Error).message}.` };
  }
  if (cache().size > 200) cache().clear();
  cache().set(url, { at: Date.now(), reading });
  return reading;
}

// --- Nettoyage par l'IA : elle choisit des blocs à retirer, elle ne réécrit jamais le texte. ---

export const AI_CLEAN_SYSTEM =
  "Tu nettoies un article de presse extrait d'une page web. On te donne ses blocs numérotés (début de chaque bloc seulement). " +
  "Repère les blocs qui ne font PAS partie de l'article : menus, fil d'Ariane, dates de publication, signatures, crédits photo isolés, " +
  "publicités, « à lire aussi », liens vers d'autres articles, messages sur les cookies ou l'abonnement, boutons de partage, mots-clés, " +
  "présentation de l'auteur. Garde tout le texte de l'article, ses intertitres, citations, images et légendes. Dans le doute, garde. " +
  'Réponds uniquement en JSON : {"retirer":[numéros]}.';

const MAX_AI_BLOCKS = 150;

/** Blocs numérotés envoyés à l'IA : 200 caractères chacun suffisent pour juger. Pure, testée. */
export function aiCleanPrompt(title: string, markdown: string): string {
  const list = markdown.split("\n\n").slice(0, MAX_AI_BLOCKS);
  return `Titre : ${title}\n\n${list.map((b, i) => `[${i}] ${b.replace(/\s+/g, " ").slice(0, 200)}`).join("\n")}`;
}

/**
 * Applique la réponse de l'IA. Refuse (null) une réponse illisible ou qui retirerait plus d'un tiers du texte :
 * une IA qui se trompe ne doit pas vider l'article. Pure, testée.
 */
export function applyAiClean(markdown: string, answer: string): string | null {
  const json = answer.match(/\{[\s\S]*\}/)?.[0];
  let drop: unknown;
  try {
    drop = json ? (JSON.parse(json) as { retirer?: unknown }).retirer : undefined;
  } catch {
    return null;
  }
  if (!Array.isArray(drop)) return null;
  const list = markdown.split("\n\n");
  const out = new Set(drop.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < Math.min(list.length, MAX_AI_BLOCKS)));
  const removed = [...out].reduce((sum, i) => sum + list[i]!.length, 0);
  if (removed > markdown.length / 3) return null;
  return list.filter((_, i) => !out.has(i)).join("\n\n");
}

/** Nettoie un article lu (en cache) avec l'IA donnée ; le résultat remplace l'entrée du cache. */
export async function aiCleanArticle(url: string, ask: (system: string, prompt: string) => Promise<string>): Promise<"ok" | "erreur"> {
  const reading = await readArticle(url);
  if (!reading.ok) return "erreur";
  if (reading.aiCleaned) return "ok";
  const markdown = applyAiClean(reading.markdown, await ask(AI_CLEAN_SYSTEM, aiCleanPrompt(reading.title, reading.markdown)));
  if (markdown === null) return "erreur";
  cache().set(url, { at: Date.now(), reading: { ...reading, markdown, aiCleaned: true } });
  return "ok";
}
