import { detectHardware, localModels, ollamaModelsDir } from "@/lib/local-ai";
import { productHuntToken } from "@/lib/radar";
import { firstParams } from "@/lib/params";
import type { Metadata } from "next";
import path from "node:path";
import { checkEngineUpdate, installEngineUpdate, muteWord, refreshClaudeLimits, saveHighlights, unmute } from "@/app/actions";
import { compareTags, installedTag, lastEngineCheck } from "@/lib/engine/update";
import { SubmitButton } from "@/components/submit-button";
import { readRateLimits } from "@/lib/claude-limits";
import type { RateWindow } from "@/lib/synth/claude-code";
import { inputCls, quietBtn, selectCls } from "@/components/ui";
import { listBackups } from "@/lib/backup";
import { aiName, config } from "@/lib/config";
import { dashboardStore } from "@/lib/dashboard/scheduler";
import { diagnose, doctor, type SourceDoctor } from "@/lib/engine/runner";
import { formatCount, formatDateTime, relativeTime, sourceLabel } from "@/lib/format";
import { readingPrefsRepo } from "@/lib/repo";
import { SIGNAL_LABELS } from "@/lib/signals";
import { readCredits, scrapeCreatorsKey } from "@/lib/signals/reddit";
import { loadTrendsConfig } from "@/lib/trends/config";
import { usageSummary, type UsageSummary } from "@/lib/usage";
import { readUserSettings } from "@/lib/user-settings";
import { AiChoice, ApiKeys, MySources } from "./mes-reglages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Réglages" };

/** Crédits offerts à l'inscription ScrapeCreators (référence de la jauge). */
const SC_FREE_CREDITS = 10_000;

const SECTIONS = [
  ["consommation", "Consommation"],
  ["mes-sources", "Mes sources"],
  ["cles", "Clés"],
  ["ia", "IA"],
  ["sources", "Sources"],
  ["lecture", "Lecture"],
  ["tendances", "Tendances"],
  ["systeme", "Système"],
] as const;

function Card({ id, title, children, wide = false }: { id?: string; title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section id={id} aria-labelledby={id ? `${id}-titre` : undefined} className={`scroll-mt-6 space-y-4 rounded-xl border border-line bg-surface p-5 ${wide ? "lg:col-span-2" : ""}`}>
      <h2 id={id ? `${id}-titre` : undefined} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Stat({ value, label, hint }: { value: string; label: string; hint?: string }) {
  return (
    <div title={hint}>
      <p className="display text-3xl leading-none">{value}</p>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  );
}

/** Barres horizontales : répartition par usage. */
function Breakdown({ items, unit }: { items: Array<{ label: string; value: number }>; unit: string }) {
  if (!items.length) return <p className="text-sm text-muted">Rien sur les 7 derniers jours.</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-1.5 text-sm" aria-label={`Répartition en ${unit} sur 7 jours`}>
      {items.slice(0, 7).map((i) => (
        <li key={i.label} className="grid grid-cols-[minmax(0,1fr)_minmax(3rem,6rem)_2rem] items-center gap-3">
          <span className="truncate text-muted">{i.label}</span>
          <span className="h-1.5 rounded-full bg-line">
            <span className="block h-full rounded-full bg-signal" style={{ width: `${(i.value / max) * 100}%` }} />
          </span>
          <span className="text-right tabular-nums">{i.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Deux séries de barres sur 14 jours : appels à Claude, crédits ScrapeCreators. */
function DaysChart({ days }: { days: UsageSummary["days"] }) {
  const w = 14 * 22;
  const h = 70;
  const maxC = Math.max(1, ...days.map((d) => d.claude));
  const maxS = Math.max(1, ...days.map((d) => d.credits));
  const df = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" });
  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${w} ${h + 14}`} className="h-24 w-full max-w-xl" role="img" aria-label="Consommation sur 14 jours">
        {days.map((d, i) => {
          const x = i * 22 + 3;
          const hc = (d.claude / maxC) * (h - 4);
          const hs = (d.credits / maxS) * (h - 4);
          const label = df.format(new Date(`${d.date}T12:00:00`));
          return (
            <g key={d.date}>
              <rect x={x} y={h - hc} width="8" height={Math.max(d.claude ? 2 : 0, hc)} rx="1.5" fill="var(--signal)">
                <title>{`${label} : ${d.claude} appel(s) à Claude`}</title>
              </rect>
              <rect x={x + 9} y={h - hs} width="8" height={Math.max(d.credits ? 2 : 0, hs)} rx="1.5" fill="var(--link)" opacity="0.7">
                <title>{`${label} : ${d.credits} crédit(s) ScrapeCreators`}</title>
              </rect>
              {i % 2 === 1 && (
                <text x={x + 8} y={h + 11} textAnchor="middle" fontSize="8" fill="var(--muted)">
                  {d.date.slice(8)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="flex gap-4 text-xs text-muted">
        <span>
          <span className="mr-1 inline-block size-2 rounded-sm bg-signal" />
          Appels à Claude
        </span>
        <span>
          <span className="mr-1 inline-block size-2 rounded-sm bg-link opacity-70" />
          Crédits ScrapeCreators
        </span>
      </figcaption>
    </figure>
  );
}

/** Jauge d'une fenêtre d'usage de l'abonnement (session 5 h ou semaine). */
function LimitBar({ label, w }: { label: string; w: RateWindow | null }) {
  if (!w) return null;
  const pct = Math.round(w.utilization * 100);
  const tone = pct >= 90 ? "bg-warn" : pct >= 70 ? "bg-signal" : "bg-link";
  const reset = w.resetsAt
    ? new Intl.DateTimeFormat("fr-FR", { weekday: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(w.resetsAt))
    : null;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="tabular-nums font-semibold">{pct} %</span>
      </div>
      <div className="h-2 rounded-full bg-line" role="img" aria-label={`${label} : ${pct} % utilisé`}>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      {reset && <p className="text-xs text-muted">réinitialisation {reset}</p>}
    </div>
  );
}

function SourceChips({ list, tone }: { list: SourceDoctor[]; tone: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {list.map((s) => (
        <li key={s.name} className={`rounded-full px-2.5 py-0.5 text-sm ring-1 ${tone}`}>
          {sourceLabel(s.name)}
        </li>
      ))}
    </ul>
  );
}

type Props = { searchParams: Promise<{ moteur?: string; message?: string; sources?: string; cle?: string; ia?: string }> };

export default async function SettingsPage({ searchParams }: Props) {
  const params = firstParams(await searchParams);
  const cfg = config();
  const engineCheck = lastEngineCheck();
  const engineInstalled = await installedTag();
  const [hw, locals] = [await detectHardware(), localModels()];
  const [d, doc] = await Promise.all([diagnose(), doctor()]);
  const usage = usageSummary();
  const limits = readRateLimits();
  const credits = readCredits();
  const hasScKey = Boolean(scrapeCreatorsKey());
  const prefs = readingPrefsRepo();
  const mutes = prefs.activeMutes();
  const store = dashboardStore();
  const backups = listBackups(path.join(cfg.dataDir, "sauvegardes"));
  let zones: Record<string, string> = {};
  try {
    const t = loadTrendsConfig();
    zones = Object.fromEntries(Object.keys(t.tableau.zones).map((z) => [z, t.zones[z] ?? z]));
  } catch {
    /* configuration illisible : signalée sur la page Tendances */
  }
  const sources = doc.ok ? doc.sources : [];
  const by = (a: SourceDoctor["audit"]) => sources.filter((s) => s.audit === a);
  const weeksLeft = credits && usage.scrapecreators.week > 0 ? Math.floor(credits.remaining / usage.scrapecreators.week) : null;

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Réglages</h1>
        <nav aria-label="Sections" className="flex flex-wrap gap-1.5">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="rounded-full px-3 py-1 text-sm text-muted ring-1 ring-line hover:text-ink hover:ring-ink">
              {label}
            </a>
          ))}
          <a href="/installation" className="rounded-full px-3 py-1 text-sm text-link ring-1 ring-line hover:ring-ink">
            Vérifier l&apos;installation
          </a>
        </nav>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card id="consommation" title="Consommation" wide>
          <div className="grid gap-8 md:grid-cols-2 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">Claude (ton abonnement)</h3>
              {limits ? (
                <div className="space-y-3 rounded-lg border border-line p-3">
                  <LimitBar label="Session (5 h)" w={limits.fiveHour} />
                  <LimitBar label="Cette semaine" w={limits.sevenDay} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted">Mesuré {relativeTime(limits.at)}, lors d&apos;un appel de Newsa</p>
                    <form action={refreshClaudeLimits}>
                      <SubmitButton label="Actualiser" pending="Mesure…" className="text-xs text-link hover:underline disabled:opacity-60" />
                    </form>
                  </div>
                </div>
              ) : (
                <form action={refreshClaudeLimits} className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  <span>Limites de session et de semaine : pas encore mesurées.</span>
                  <SubmitButton label="Mesurer" pending="Mesure…" className="text-link hover:underline disabled:opacity-60" />
                </form>
              )}
              <div className="grid grid-cols-3 gap-4">
                <Stat value={String(usage.claude.today)} label="appels aujourd'hui" />
                <Stat value={String(usage.claude.week)} label="sur 7 jours" />
                <Stat value={String(usage.claude.month)} label="sur 30 jours" />
              </div>
              {usage.claude.tokensWeek > 0 && (
                <p className="text-sm text-muted" title="Jetons d'entrée (cache compris) et de sortie annoncés par Claude Code">
                  ≈ {formatCount(usage.claude.tokensWeek)} jetons traités en 7 jours
                </p>
              )}
              {usage.claude.failedWeek > 0 && <p className="text-sm text-warn">{usage.claude.failedWeek} appel(s) en échec cette semaine</p>}
              <Breakdown items={usage.claude.byPurposeWeek.map((p) => ({ label: p.purpose, value: p.calls }))} unit="appels" />
            </div>
            <div className="space-y-4">
              <h3 className="text-sm font-semibold">ScrapeCreators (Reddit, réseaux)</h3>
              {hasScKey && credits ? (
                <>
                  <Stat value={credits.remaining.toLocaleString("fr-FR")} label={`crédits restants (constaté ${relativeTime(credits.at)})`} />
                  <div className="h-2 rounded-full bg-line" role="img" aria-label={`${Math.round((credits.remaining / SC_FREE_CREDITS) * 100)} % des crédits gratuits restants`}>
                    <div className="h-full rounded-full bg-link" style={{ width: `${Math.min(100, (credits.remaining / SC_FREE_CREDITS) * 100)}%` }} />
                  </div>
                  <p className="text-sm text-muted">
                    {usage.scrapecreators.week} crédit(s) en 7 jours, {usage.scrapecreators.month} en 30 jours
                    {weeksLeft !== null && ` · à ce rythme, environ ${weeksLeft} semaine(s)`}
                  </p>
                </>
              ) : hasScKey ? (
                <p className="text-sm text-muted">Clé présente ; le solde s&apos;affichera après le prochain relevé avec Reddit.</p>
              ) : (
                <p className="text-sm text-warn">Pas de clé : Reddit reste limité.</p>
              )}
              <Breakdown items={usage.scrapecreators.byPurposeWeek.map((p) => ({ label: p.purpose, value: p.credits }))} unit="crédits" />
              <p className="text-xs text-muted">Les recherches peuvent aussi en dépenser quand Reddit répond peu : visible dans le solde, pas dans le détail.</p>
            </div>
            <div className="space-y-2 md:col-span-2 2xl:col-span-1">
              <h3 className="text-sm font-semibold">14 derniers jours</h3>
              <DaysChart days={usage.days} />
              <p className="text-xs text-muted">Mesure en place depuis le 2 décembre : les jours d&apos;avant restent à zéro.</p>
            </div>
          </div>
        </Card>

        <Card id="sources" title="Sources des recherches" wide>
          {!doc.ok ? (
            <p className="text-sm text-warn">Diagnostic indisponible : {doc.error}</p>
          ) : (
            <div className="space-y-4">
              {by("working").length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-ok">Fonctionnent</h3>
                  <SourceChips list={by("working")} tone="text-ink ring-ok/50" />
                </div>
              )}
              {by("unverified").length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold">Activées, pas encore vérifiées</h3>
                  <SourceChips list={by("unverified")} tone="text-ink ring-line" />
                </div>
              )}
              {by("not-working").length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-warn">Ne fonctionnent pas</h3>
                  <ul className="space-y-1 text-sm">
                    {by("not-working").map((s) => (
                      <li key={s.name}>
                        <span className="font-medium">{sourceLabel(s.name)}</span>
                        {s.name === "web" || s.name === "grounding" ? (
                          <span className="text-muted"> : couverte par la recherche presse de Newsa (Google News et tes flux).</span>
                        ) : (
                          s.fix && <span className="text-muted"> : {s.fix}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer text-muted hover:text-ink">
                  {by("could-be-on").length} sources disponibles avec un réglage, {by("opt-in").length} optionnelles désactivées
                </summary>
                <ul className="mt-2 space-y-1">
                  {by("could-be-on").map((s) => (
                    <li key={s.name}>
                      <span className="font-medium">{sourceLabel(s.name)}</span>
                      {s.fix && <span className="text-muted"> : {s.fix}</span>}
                    </li>
                  ))}
                </ul>
              </details>
              {d.ok && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted hover:text-ink">Identifiants et outils détectés</summary>
                  <div className="mt-2 space-y-2">
                    <p>
                      <span className="text-muted">Identifiants : </span>
                      {d.credentials.filter((c) => c.present).map((c) => c.label).join(", ") || "aucun"}
                    </p>
                    <p>
                      <span className="text-muted">Outils : </span>
                      {Object.entries(d.externalCommands)
                        .filter(([, ok]) => ok)
                        .map(([k]) => k)
                        .join(", ") || "aucun"}
                    </p>
                    <p className="text-muted">
                      Clés et mots de passe dans <code>~/.config/last30days/.env</code> (une par ligne, <code>NOM=valeur</code>).
                    </p>
                  </div>
                </details>
              )}
            </div>
          )}
          <div className="space-y-1 border-t border-line pt-4 text-sm">
            <h3 className="font-semibold">Radar : Product Hunt</h3>
            {productHuntToken() ? (
              <p className="text-ok">Jeton présent : votes et icônes des applications.</p>
            ) : (
              <>
                <p className="text-muted">
                  Sans jeton, le Radar lit le flux public : ni votes ni icônes. Pour les ajouter (gratuit) : sur producthunt.com, menu de ton compte → API Dashboard →
                  « Add an application » (nom au choix, adresse https://localhost : elle ne sert pas), puis « Create Token » en bas de la page.
                </p>
                <p className="text-muted">
                  Colle-le dans <code>.env.local</code> sur une ligne <code>PRODUCTHUNT_TOKEN=…</code>, puis relance Newsa.
                </p>
              </>
            )}
          </div>
        </Card>

        <Card id="lecture" title="Lecture">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Mots surlignés</h3>
            <p className="text-sm text-muted">Noms, entreprises, lieux que tu suis : ils ressortent partout. Un par ligne.</p>
            <form action={saveHighlights} className="space-y-2">
              <textarea name="terms" rows={3} defaultValue={prefs.highlights().join("\n")} placeholder={"Godot\nNvidia\nAssemblée nationale"} className={`${inputCls} font-mono text-sm`} />
              <button className={quietBtn}>Enregistrer</button>
            </form>
          </div>
          <div className="space-y-2 border-t border-line pt-4">
            <h3 className="text-sm font-semibold">Masqués</h3>
            {mutes.length ? (
              <ul className="space-y-1 text-sm">
                {mutes.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-x-3">
                    <span>
                      {m.kind === "sujet" ? "Sujet" : "Mot"} « {m.label} »
                    </span>
                    <span className="text-muted">{m.until ? `jusqu'à ${formatDateTime(m.until)}` : "pour toujours"}</span>
                    <form action={unmute}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="back" value="/reglages#lecture" />
                      <button className="text-link hover:underline">Ne plus masquer</button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Rien de masqué. Chaque sujet du tableau des tendances a une action « Masquer ».</p>
            )}
            <form action={muteWord} className="flex flex-wrap items-center gap-2 pt-1">
              <input name="word" required minLength={2} maxLength={60} placeholder="Masquer un mot, ex. F1" className={`${inputCls} w-48`} />
              <select name="days" defaultValue="7" className={selectCls}>
                <option value="1">1 jour</option>
                <option value="7">7 jours</option>
                <option value="30">30 jours</option>
                <option value="toujours">Toujours</option>
              </select>
              <button className={quietBtn}>Masquer</button>
            </form>
          </div>
        </Card>

        <Card id="mes-sources" title="Mes sources" wide>
          <MySources s={readUserSettings(cfg.dataDir)} language={cfg.briefLanguage} message={params.sources} />
        </Card>

        <Card id="ia" title="IA qui rédige">
          <AiChoice message={params.ia} />
        </Card>

        <Card id="cles" title="Clés des sources">
          <ApiKeys message={params.cle} />
        </Card>

        <Card id="tendances" title="Tableau des tendances">
          {Object.keys(zones).length ? (
            <ul className="space-y-3 text-sm">
              {Object.entries(zones).map(([z, label]) => {
                const last = store.recentDone(z, 1)[0];
                return (
                  <li key={z} className="space-y-1">
                    <p className="font-medium">
                      {label} <span className="font-normal text-muted">· {last ? `relevé ${relativeTime(last.finishedAt ?? last.createdAt)}` : "aucun relevé"}</span>
                    </p>
                    {last && (
                      <ul className="flex flex-wrap gap-1">
                        {last.signals.map((s) => (
                          <li key={s.signal} className={`rounded-full px-2 py-0.5 text-xs ring-1 ${s.ok ? "ring-line" : "text-warn ring-warn/40"}`} title={s.error}>
                            {SIGNAL_LABELS[s.signal]} {s.ok ? s.count : "✗"}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">Configuration des tendances illisible.</p>
          )}
          <p className="text-xs text-muted">Relevés lancés uniquement au clic. Sources dans « Mes sources », plus haut.</p>
        </Card>

        <Card id="systeme" title="Système" wide>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ["Rédaction des briefs", cfg.synthProvider === "claude-code" ? `Claude Code${cfg.claudeModel ? ` (${cfg.claudeModel})` : ""}` : cfg.synthProvider === "ollama" ? aiName(cfg) : "Sans IA (brief brut)"],
                ["Langue des briefs", cfg.briefLanguage],
                ["Python", cfg.python],
                ["Moteur last30days", `${engineInstalled ?? "version inconnue"} · ${cfg.engineDir}`],
                ["Base de données", cfg.dbPath],
                ["Sauvegardes", backups.length ? `${backups.length} copie(s), la dernière : ${backups[0]}` : "aucune pour l'instant"],
                [
                  "IA locale (repères du Radar)",
                  `${hw.gpu ? `${hw.gpu}, ${hw.vramGiB.toLocaleString("fr-FR")} Gio` : "pas de carte NVIDIA détectée"} · ${hw.ramGiB.toLocaleString("fr-FR")} Gio de mémoire vive`,
                ],
                [
                  "Modèles Ollama",
                  locals.length
                    ? locals.map((l) => `${l.name}${l.quant ? ` (${l.quant}, ${l.sizeGiB.toLocaleString("fr-FR")} Gio)` : ""}`).join(", ")
                    : `aucun trouvé dans ${ollamaModelsDir()}`,
                ],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
            {cfg.mock && (
              <div>
                <dt className="text-xs text-muted">Mode démo</dt>
                <dd className="text-warn">Activé : données factices</dd>
              </div>
            )}
          </dl>
          <div className="space-y-2 border-t border-line pt-4">
            <h3 className="text-sm font-semibold">Mise à jour du moteur</h3>
            {params.moteur && params.message && (
              <p className={`text-sm ${params.moteur === "ok" ? "text-ok" : "text-warn"}`}>{params.message}</p>
            )}
            {engineCheck && !engineCheck.error && engineCheck.latest && engineInstalled && compareTags(engineCheck.latest, engineInstalled) > 0 ? (
              <form action={installEngineUpdate} className="flex flex-wrap items-center gap-3 text-sm">
                <input type="hidden" name="tag" value={engineCheck.latest} />
                <span>
                  Version <strong>{engineCheck.latest}</strong> disponible (installée : {engineInstalled}).
                </span>
                <SubmitButton label={`Mettre à jour vers ${engineCheck.latest}`} pending="Installation et test…" className={quietBtn} />
              </form>
            ) : (
              <p className="text-sm text-muted">
                {engineCheck?.error
                  ? `Vérification impossible : ${engineCheck.error}`
                  : engineCheck
                    ? `À jour (${engineInstalled ?? "?"}), vérifié ${relativeTime(engineCheck.at)}.`
                    : "Pas encore vérifié."}
              </p>
            )}
            <form action={checkEngineUpdate}>
              <SubmitButton label="Vérifier les mises à jour" pending="Vérification…" className="text-sm text-link hover:underline disabled:opacity-60" />
            </form>
            <p className="text-xs text-muted">Vérifiée automatiquement à l&apos;ouverture de Newsa, au plus une fois par jour ; rien n&apos;est installé sans ton clic. Un point apparaît à côté de « Réglages » quand une version est disponible. Une nouvelle version est testée en mode démo juste après l&apos;installation ; en cas d&apos;échec, Newsa revient à la précédente.</p>
          </div>
          <p className="text-xs text-muted">La langue se change dans « Mes sources » ; les autres valeurs dans .env.local, puis en relançant Newsa.</p>
        </Card>
      </div>
    </div>
  );
}
