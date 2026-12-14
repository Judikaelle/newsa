"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cancelRun as cancelQueuedOrRunning, enqueueDiscover, enqueueResearch } from "@/lib/jobs/background";
import { watchWindowDays } from "@/lib/jobs/schedule";
import { runsRepo, watchesRepo } from "@/lib/repo";
import type { DiscoverOptions } from "@/lib/types";

const Depth = z.enum(["quick", "default", "deep"]);
const Topic = z.string().trim().min(2, "Sujet trop court").max(200, "Sujet trop long");

const ResearchForm = z.object({
  topic: Topic,
  depth: Depth.default("default"),
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export async function startResearch(form: FormData): Promise<void> {
  const input = ResearchForm.parse(Object.fromEntries(form));
  const run = enqueueResearch(input.topic, input.depth, input.days);
  redirect(`/runs/${run.id}`);
}

const Key = z.string().regex(/^[a-z0-9_-]{1,32}$/);

const DiscoverForm = z.object({
  domain: z.string().trim().max(120).default(""),
  shallow: z.literal("on").optional(),
  zone: Key.default("monde"),
  theme: Key.default("tout"),
});

export async function startDiscover(form: FormData): Promise<void> {
  const input = DiscoverForm.parse(Object.fromEntries(form));
  const run = enqueueDiscover(input.domain, { shallow: input.shallow === "on", zone: input.zone, theme: input.theme });
  redirect(`/runs/${run.id}`);
}

const Id = z.string().uuid();

export async function rerun(form: FormData): Promise<void> {
  const run = runsRepo().get(Id.parse(form.get("id")));
  if (!run) redirect("/");
  const next =
    run.kind === "discover"
      ? enqueueDiscover(run.topic, run.options as DiscoverOptions)
      : enqueueResearch(
          run.topic,
          "depth" in run.options ? run.options.depth : "default",
          "days" in run.options ? run.options.days : 30,
          run.watchId,
        );
  redirect(`/runs/${next.id}`);
}

export async function cancelRun(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  cancelQueuedOrRunning(id);
  revalidatePath(`/runs/${id}`);
  redirect(`/runs/${id}`);
}

export async function deleteRun(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  const back = z.string().regex(/^\/(?![/\\])/).catch("/").parse(form.get("back"));
  runsRepo().delete(id);
  revalidatePath("/");
  redirect(back);
}

const WatchForm = z.object({
  topic: Topic,
  frequency: z.enum(["daily", "weekly"]),
  hour: z.coerce.number().int().min(0).max(23),
  weekday: z.coerce.number().int().min(0).max(6).default(1),
  depth: Depth.default("default"),
});

export async function createWatch(form: FormData): Promise<void> {
  const input = WatchForm.parse(Object.fromEntries(form));
  watchesRepo().create(input);
  revalidatePath("/veille");
  redirect("/veille");
}

export async function updateWatch(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  const input = WatchForm.parse(Object.fromEntries(form));
  watchesRepo().update(id, input);
  revalidatePath("/veille");
  redirect("/veille");
}

export async function toggleWatch(form: FormData): Promise<void> {
  const id = Id.parse(form.get("id"));
  const w = watchesRepo().get(id);
  if (w) watchesRepo().setEnabled(id, !w.enabled);
  revalidatePath("/veille");
}

export async function deleteWatch(form: FormData): Promise<void> {
  watchesRepo().delete(Id.parse(form.get("id")));
  revalidatePath("/veille");
}

export async function runWatchNow(form: FormData): Promise<void> {
  const w = watchesRepo().get(Id.parse(form.get("id")));
  if (!w) redirect("/veille");
  const run = enqueueResearch(w.topic, w.depth, watchWindowDays(w.frequency), w.id);
  redirect(`/runs/${run.id}`);
}

export async function refreshDashboard(form: FormData): Promise<void> {
  const zone = Key.parse(form.get("zone"));
  const theme = Key.catch("tout").parse(form.get("theme"));
  const { refreshZone } = await import("@/lib/dashboard/scheduler");
  refreshZone(zone);
  revalidatePath("/tendances");
  redirect(`/tendances?zone=${zone}&theme=${theme}`);
}

const QuestionForm = z.object({ id: Id, question: z.string().trim().min(3).max(500) });

export async function askAboutBrief(form: FormData): Promise<void> {
  const input = QuestionForm.parse({ id: form.get("id"), question: form.get("question") });
  const run = runsRepo().get(input.id);
  if (!run || run.status !== "done" || run.kind !== "research") redirect(`/runs/${input.id}`);
  const { answerQuestion } = await import("@/lib/questions");
  const q = await answerQuestion(run, input.question);
  revalidatePath(`/runs/${run.id}`);
  redirect(`/runs/${run.id}#q-${q.id}`);
}

export async function deleteQuestion(form: FormData): Promise<void> {
  const run = Id.parse(form.get("run"));
  const { questionsRepo } = await import("@/lib/questions");
  questionsRepo().delete(Id.parse(form.get("id")));
  revalidatePath(`/runs/${run}`);
  redirect(`/runs/${run}#questions`);
}

export async function summarizeDashboard(form: FormData): Promise<void> {
  const zone = Key.parse(form.get("zone"));
  const theme = Key.catch("tout").parse(form.get("theme"));
  const { dashboardView } = await import("@/lib/dashboard/view");
  const { dashboardStore } = await import("@/lib/dashboard/scheduler");
  const { summarizeSnapshot } = await import("@/lib/dashboard/summary");
  const { loadTrendsConfig } = await import("@/lib/trends/config");
  const { config } = await import("@/lib/config");
  const view = dashboardView(zone, "tout");
  let failed = false;
  if (view.snapshot) {
    try {
      const zoneLabel = loadTrendsConfig().zones[zone] ?? zone;
      await summarizeSnapshot({ store: dashboardStore(), snapshotId: view.snapshot.id, zoneLabel, topics: view.topics, language: config().briefLanguage });
    } catch {
      failed = true;
    }
  }
  revalidatePath("/tendances");
  redirect(`/tendances?zone=${zone}&theme=${theme}${failed ? "&resume=echec" : ""}#brief-tendances`);
}

export async function startMorningPoint(): Promise<void> {
  const { startMorning } = await import("@/lib/dashboard/morning");
  startMorning();
  // Pas de redirection vers #point-du-matin : le bouton est déjà dans la section, l'ancre faisait défiler la page.
  revalidatePath("/");
}

export async function writeTopicSheet(form: FormData): Promise<void> {
  const key = z.string().regex(/^[a-f0-9]{6,20}$/).parse(form.get("key"));
  const { dashboardStore } = await import("@/lib/dashboard/scheduler");
  const { writeSheet } = await import("@/lib/dashboard/sheet");
  const { readingPrefsRepo } = await import("@/lib/repo");
  const { loadTrendsConfig } = await import("@/lib/trends/config");
  const { config } = await import("@/lib/config");
  const appearances = dashboardStore().historyOf(key);
  const last = appearances[appearances.length - 1];
  let failed = false;
  if (last) {
    try {
      const zoneLabel = loadTrendsConfig().zones[last.zone] ?? last.zone;
      const md = await writeSheet({ topic: last, appearances, zoneLabel, language: config().briefLanguage });
      readingPrefsRepo().saveSheet(key, last.zone, md);
    } catch {
      failed = true;
    }
  }
  revalidatePath(`/tendances/sujet/${key}`);
  redirect(`/tendances/sujet/${key}${failed ? "?fiche=echec" : ""}#fiche`);
}

const MuteDays = z.enum(["1", "7", "30", "toujours"]);

export async function muteTopic(form: FormData): Promise<void> {
  const key = z.string().regex(/^[a-f0-9]{6,20}$/).parse(form.get("key"));
  const label = z.string().trim().min(1).max(120).parse(form.get("label"));
  const days = MuteDays.parse(form.get("days"));
  const back = z.string().regex(/^\/(?![/\\])/).catch("/tendances").parse(form.get("back"));
  const { readingPrefsRepo } = await import("@/lib/repo");
  readingPrefsRepo().mute("sujet", key, label, days === "toujours" ? null : Number(days));
  revalidatePath("/");
  revalidatePath("/tendances");
  redirect(back);
}

export async function muteWord(form: FormData): Promise<void> {
  const word = z.string().trim().min(2).max(60).parse(form.get("word"));
  const days = MuteDays.parse(form.get("days"));
  const { readingPrefsRepo } = await import("@/lib/repo");
  readingPrefsRepo().mute("mot", word, word, days === "toujours" ? null : Number(days));
  revalidatePath("/reglages");
  redirect("/reglages#lecture");
}

export async function unmute(form: FormData): Promise<void> {
  const { readingPrefsRepo } = await import("@/lib/repo");
  readingPrefsRepo().unmute(z.string().uuid().parse(form.get("id")));
  revalidatePath("/reglages");
  redirect(z.string().regex(/^\/(?![/\\])/).catch("/reglages#lecture").parse(form.get("back")));
}

export async function saveHighlights(form: FormData): Promise<void> {
  const text = z.string().max(3000).catch("").parse(form.get("terms"));
  const { readingPrefsRepo } = await import("@/lib/repo");
  readingPrefsRepo().setHighlights(text.split(/[\n,]/));
  revalidatePath("/", "layout");
  redirect("/reglages#lecture");
}

export async function writeWeekReview(): Promise<void> {
  const { writeWeek } = await import("@/lib/dashboard/week");
  const { db } = await import("@/lib/db");
  const { loadTrendsConfig } = await import("@/lib/trends/config");
  const { config } = await import("@/lib/config");
  let failed = false;
  try {
    await writeWeek(db(), loadTrendsConfig().zones, config().briefLanguage);
  } catch {
    failed = true;
  }
  revalidatePath("/");
  redirect(`/${failed ? "?semaine=echec" : ""}#ta-semaine`);
}

/** Actualise les limites de l'abonnement Claude par un appel minuscule. */
export async function refreshClaudeLimits(): Promise<void> {
  const { askClaude } = await import("@/lib/synth/claude-code");
  try {
    await askClaude({ purpose: "mesure des limites", system: "Réponds par un seul mot.", prompt: "Réponds : ok", timeoutMs: 60_000 });
  } catch {
    /* la page affichera la dernière mesure connue */
  }
  revalidatePath("/reglages");
  redirect("/reglages#consommation");
}

export async function checkEngineUpdate(): Promise<void> {
  const { checkEngine } = await import("@/lib/engine/update");
  await checkEngine();
  revalidatePath("/reglages");
  redirect("/reglages#systeme");
}

export async function installEngineUpdate(form: FormData): Promise<void> {
  const tag = z.string().regex(/^v\d+\.\d+\.\d+$/).parse(form.get("tag"));
  const { updateEngine } = await import("@/lib/engine/update");
  const r = await updateEngine(tag);
  revalidatePath("/reglages");
  redirect(`/reglages?moteur=${r.ok ? "ok" : "echec"}&message=${encodeURIComponent(r.message.slice(0, 300))}#systeme`);
}

const RadarUrl = z
  .string()
  .url()
  .max(500)
  .refine((u) => u.startsWith("https://"), "lien https attendu");
const RadarFavoriteForm = z.object({
  url: RadarUrl,
  source: z.enum(["github", "huggingface", "producthunt", "flathub", "hackernews", "jdh", "steam"]),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).optional().transform((v) => v || null),
  image: z
    .string()
    .max(500)
    .optional()
    .transform((v) => (v && v.startsWith("https://") ? v : null)),
  metric: z.string().trim().max(80).optional().transform((v) => v || null),
});

/** Ajoute ou retire un élément des favoris « À regarder » du Radar. */
export async function toggleRadarFavorite(form: FormData): Promise<void> {
  const { addFavorite, favoriteUrls, removeFavorite, saveStars, withStarPoint } = await import("@/lib/radar-store");
  const input = RadarFavoriteForm.parse(Object.fromEntries(form));
  if (favoriteUrls().has(input.url)) {
    removeFavorite(input.url);
  } else {
    addFavorite(input);
    if (input.source === "github") {
      // Premier relevé d'étoiles tout de suite : la progression part de l'ajout.
      const { githubStars } = await import("@/lib/radar");
      const stars = await githubStars(input.url);
      if (stars !== null) saveStars(input.url, withStarPoint([], stars));
    }
  }
  revalidatePath("/radar");
}

/** Page Réglages, « Mes sources » : ce qui n'est pas coché est retiré du réglage par défaut. */
export async function saveMySources(form: FormData): Promise<void> {
  const { loadDefaultTrendsConfig } = await import("@/lib/trends/config");
  const { readUserSettings, writeUserSettings, parseSubreddits, AddedFeedSchema } = await import("@/lib/user-settings");
  const { RADAR_SOURCES } = await import("@/lib/radar");
  const { config } = await import("@/lib/config");
  const dir = config().dataDir;
  const def = loadDefaultTrendsConfig();
  const before = readUserSettings(dir);
  const checked = (name: string) => new Set(form.getAll(name).map(String));
  const zones = checked("zone");
  const themes = checked("theme");
  const radar = checked("radar");
  const feeds = checked("flux");
  const reddit: Record<string, string[]> = {};
  for (const key of Object.keys(def.reddit)) {
    const list = parseSubreddits(String(form.get(`reddit:${key}`) ?? ""));
    if (list.join() !== def.reddit[key]!.join()) reddit[key] = list;
  }
  const added = before.fluxAjoutes.filter((f) => feeds.has(f.url));
  const nom = String(form.get("nouveau_nom") ?? "").trim();
  const url = String(form.get("nouveau_url") ?? "").trim();
  const [zone, theme] = String(form.get("nouveau_cible") ?? "").split("/");
  let erreur = "";
  if (nom || url) {
    const feed = AddedFeedSchema.safeParse({ nom, url, zone, theme });
    if (feed.success && /^https?:/.test(url)) added.push(feed.data);
    else erreur = "Flux non ajouté : il faut un nom et une adresse http(s) valide.";
  }
  // Au moins une zone du tableau reste : sans elle, l'accueil et les Tendances n'auraient rien à montrer.
  const dash = Object.keys(def.tableau.zones);
  if (!dash.some((d) => zones.has(d)) && dash[0]) zones.add(dash[0]);
  writeUserSettings(dir, {
    langue: z.string().trim().min(1).max(40).optional().catch(undefined).parse(String(form.get("langue") ?? "").trim() || undefined),
    zonesMasquees: Object.keys(def.zones).filter((id) => !zones.has(id)),
    themesMasques: Object.keys(def.themes).filter((t) => t !== "tout" && !themes.has(t)),
    fluxRetires: def.presse.map((f) => f.url).filter((u) => !feeds.has(u)),
    fluxAjoutes: added,
    reddit,
    radarMasque: RADAR_SOURCES.map((s) => s.id).filter((id) => !radar.has(id)),
  });
  revalidatePath("/", "layout");
  redirect(`/reglages?${erreur ? `sources=${encodeURIComponent(erreur)}` : "sources=ok"}#mes-sources`);
}

/** Page Réglages, « Clés » : la valeur va directement dans le fichier du moteur, jamais ailleurs. */
export async function saveApiKey(form: FormData): Promise<void> {
  const { KEYS, saveKey } = await import("@/lib/keys");
  const name = z.enum(KEYS.map((k) => k.id) as [string, ...string[]]).parse(form.get("name"));
  const value = z.string().max(500).regex(/^[^\r\n]*$/).parse(form.get("remove") ? "" : (form.get("value") ?? ""));
  if (!form.get("remove") && !value.trim()) redirect("/reglages#cles");
  saveKey(name, value);
  revalidatePath("/", "layout");
  redirect("/reglages?cle=ok#cles");
}

/** Page Réglages, « IA qui rédige » : Claude Code, Ollama (IA locale) ou aucune. */
export async function saveAi(form: FormData): Promise<void> {
  const { readUserSettings, writeUserSettings } = await import("@/lib/user-settings");
  const { config, SynthProvider } = await import("@/lib/config");
  const dir = config().dataDir;
  const ia = SynthProvider.parse(form.get("ia"));
  const model = z.string().trim().max(100).catch("").parse(form.get("modele"));
  writeUserSettings(dir, { ...readUserSettings(dir), ia, ...(model ? { ollamaModele: model } : {}) });
  revalidatePath("/", "layout");
  redirect("/reglages?ia=ok#ia");
}

/** Page de lecture, « Nettoyer avec l'IA » : l'IA retire les blocs parasites, sans réécrire le texte. */
export async function cleanReadingWithAi(form: FormData): Promise<void> {
  const { aiCleanArticle } = await import("@/lib/presse/lecture");
  const { askClaude } = await import("@/lib/synth/claude-code");
  const url = z.string().max(2000).catch("").parse(form.get("url"));
  const retour = z.string().max(2000).catch("").parse(form.get("retour"));
  const result = await aiCleanArticle(url, (system, prompt) =>
    askClaude({ purpose: "nettoyage d'article", system, prompt, timeoutMs: 3 * 60_000 }),
  ).catch(() => "erreur" as const);
  const q = new URLSearchParams({ url, ...(retour ? { retour } : {}), ...(result === "erreur" ? { nettoyage: "erreur" } : {}) });
  redirect(`/lire?${q}`);
}
