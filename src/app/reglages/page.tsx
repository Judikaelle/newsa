import type { Metadata } from "next";
import path from "node:path";
import { listBackups } from "@/lib/backup";
import { config } from "@/lib/config";
import { diagnose, doctor, type SourceAudit, type SourceDoctor } from "@/lib/engine/runner";
import { dashboardStore } from "@/lib/dashboard/scheduler";
import { formatDateTime, relativeTime } from "@/lib/format";
import { muteWord, saveHighlights, unmute } from "@/app/actions";
import { inputCls, quietBtn, selectCls } from "@/components/ui";
import { readingPrefsRepo } from "@/lib/repo";
import { readCredits, scrapeCreatorsKey } from "@/lib/signals/reddit";
import { SIGNAL_LABELS } from "@/lib/signals";
import { loadTrendsConfig } from "@/lib/trends/config";
import { sourceLabel } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Réglages" };

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-line py-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
      <dt className="text-muted">{k}</dt>
      <dd className="break-words">{v}</dd>
    </div>
  );
}

const AUDIT: ReadonlyArray<{ state: SourceAudit; title: string; tone: string }> = [
  { state: "working", title: "Fonctionnent", tone: "text-ok" },
  { state: "unverified", title: "Activées, pas encore vérifiées", tone: "text-ink" },
  { state: "not-working", title: "Ne fonctionnent pas", tone: "text-warn" },
  { state: "could-be-on", title: "Disponibles avec un réglage", tone: "text-muted" },
];

function DoctorSection({ sources }: { sources: SourceDoctor[] }) {
  return (
    <div className="space-y-4">
      {AUDIT.map(({ state, title, tone }) => {
        const list = sources.filter((s) => s.audit === state);
        if (!list.length) return null;
        return (
          <div key={state}>
            <h3 className={`text-sm font-semibold ${tone}`}>
              {title} ({list.length})
            </h3>
            {state === "working" || state === "unverified" ? (
              <p className="text-sm">{list.map((s) => sourceLabel(s.name)).join(", ")}</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {list.map((s) => (
                  <li key={s.name}>
                    <span className="font-medium">{sourceLabel(s.name)}</span>
                    {s.fix && <span className="text-muted"> : {s.fix}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <p className="text-xs text-muted">
        {sources.filter((s) => s.audit === "opt-in").length} sources optionnelles désactivées par défaut. État fourni par le diagnostic du moteur (mis en cache quelques minutes).
      </p>
    </div>
  );
}

export default async function SettingsPage() {
  const cfg = config();
  const [d, doc] = await Promise.all([diagnose(), doctor()]);
  const credits = readCredits();
  const hasScKey = Boolean(scrapeCreatorsKey());
  let zones: Record<string, string> = {};
  try {
    const t = loadTrendsConfig();
    zones = Object.fromEntries(Object.keys(t.tableau.zones).map((z) => [z, t.zones[z] ?? z]));
  } catch {
    /* configuration illisible : signalée sur la page Tendances */
  }
  const store = dashboardStore();
  const prefs = readingPrefsRepo();
  const mutes = prefs.activeMutes();
  const missing = d.credentials.filter((c) => !c.present);
  const present = d.credentials.filter((c) => c.present);

  return (
    <div className="max-w-3xl space-y-14">
      <header className="space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Réglages</h1>
        <p className="text-lg text-muted">
          Ces valeurs se changent dans <code className="text-ink">.env.local</code>, puis en relançant Newsa.
        </p>
      </header>

      <section aria-labelledby="cfg">
        <h2 id="cfg" className="mb-2 text-xl font-semibold">
          Newsa
        </h2>
        <dl>
          <Row k="Rédaction des briefs" v={cfg.synthProvider === "claude-code" ? `Claude Code (${cfg.claudeBin}${cfg.claudeModel ? `, modèle ${cfg.claudeModel}` : ""})` : "Aucune IA : brief brut"} />
          <Row k="Langue des briefs" v={cfg.briefLanguage} />
          <Row k="Python" v={cfg.python} />
          <Row k="Moteur last30days" v={cfg.engineDir} />
          <Row k="Base de données" v={cfg.dbPath} />
          <Row
            k="Sauvegardes"
            v={(() => {
              const list = listBackups(path.join(cfg.dataDir, "sauvegardes"));
              return list.length
                ? `${list.length} copie(s) quotidienne(s), la plus récente : ${list[0]} (dans ${path.join(cfg.dataDir, "sauvegardes")})`
                : "Aucune pour l'instant (la première est faite au démarrage de Newsa).";
            })()}
          />
          {cfg.mock && <Row k="Mode démo" v={<span className="text-warn">Activé : données factices du moteur</span>} />}
        </dl>
      </section>

      <section id="lecture" aria-labelledby="lecture-titre" className="space-y-5">
        <h2 id="lecture-titre" className="text-xl font-semibold">
          Lecture
        </h2>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Mots surlignés</h3>
          <p className="text-sm text-muted">Noms, entreprises, lieux que tu suis : ils ressortent partout dans Newsa (briefs, tendances, fiches). Un par ligne.</p>
          <form action={saveHighlights} className="space-y-2">
            <textarea name="terms" rows={4} defaultValue={prefs.highlights().join("\n")} placeholder={"Godot\nNvidia\nAssemblée nationale"} className={`${inputCls} max-w-md font-mono text-sm`} />
            <button className={quietBtn}>Enregistrer</button>
          </form>
        </div>
        <div className="space-y-2">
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
            <p className="text-sm text-muted">Rien de masqué. Sur le tableau des tendances, chaque sujet a une action « Masquer ».</p>
          )}
          <form action={muteWord} className="flex flex-wrap items-center gap-2 pt-1">
            <input name="word" required minLength={2} maxLength={60} placeholder="Masquer un mot, ex. F1" className={`${inputCls} w-56`} />
            <select name="days" defaultValue="7" className={selectCls}>
              <option value="1">1 jour</option>
              <option value="7">7 jours</option>
              <option value="30">30 jours</option>
              <option value="toujours">Toujours</option>
            </select>
            <button className={quietBtn}>Masquer</button>
          </form>
        </div>
      </section>

      <section aria-labelledby="etat" className="space-y-4">
        <h2 id="etat" className="text-xl font-semibold">
          État des sources (recherches)
        </h2>
        {doc.ok ? <DoctorSection sources={doc.sources} /> : <p className="text-sm text-warn">Diagnostic indisponible : {doc.error}</p>}
      </section>

      <section aria-labelledby="sc" className="space-y-2">
        <h2 id="sc" className="text-xl font-semibold">
          ScrapeCreators
        </h2>
        {hasScKey ? (
          <p>
            Clé présente.{" "}
            {credits ? (
              <>
                <span className="font-semibold">{credits.remaining.toLocaleString("fr-FR")} crédits restants</span>
                <span className="text-muted"> (constaté {relativeTime(credits.at)})</span>
              </>
            ) : (
              <span className="text-muted">Crédits restants connus après le prochain relevé des tendances.</span>
            )}
          </p>
        ) : (
          <p className="text-warn">Pas de clé : Reddit reste limité. Elle se crée en se connectant avec GitHub (10 000 crédits gratuits).</p>
        )}
        <p className="text-sm text-muted">Utilisée pour Reddit (recherches quand l&apos;accès gratuit est trop maigre, et tableau des tendances : 1 crédit par subreddit et par relevé).</p>
      </section>

      {Object.keys(zones).length > 0 && (
        <section aria-labelledby="tab" className="space-y-3">
          <h2 id="tab" className="text-xl font-semibold">
            Tableau des tendances
          </h2>
          {Object.entries(zones).map(([z, label]) => {
            const last = store.recentDone(z, 1)[0];
            return (
              <div key={z} className="text-sm">
                <p className="font-medium">
                  {label} : {last ? `dernier relevé ${relativeTime(last.finishedAt ?? last.createdAt)}` : "aucun relevé"}
                </p>
                {last && (
                  <p className="text-muted">
                    {last.signals.map((s) => `${SIGNAL_LABELS[s.signal]} ${s.ok ? `✓ ${s.count}` : `✗ ${s.error ?? ""}`}`).join(" · ")}
                  </p>
                )}
              </div>
            );
          })}
          <p className="text-xs text-muted">Relevés lancés uniquement au clic (page Tendances). Sources dans config/tendances.json.</p>
        </section>
      )}

      <section aria-labelledby="src" className="space-y-4">
        <h2 id="src" className="text-xl font-semibold">
          Identifiants et outils
        </h2>
        {!d.ok ? (
          <pre className="whitespace-pre-wrap rounded-lg border border-line bg-surface p-4 text-sm text-warn">{d.error}</pre>
        ) : (
          <>
            <p>
              <span className="text-muted">Actives sans configuration : </span>
              {d.availableSources.map(sourceLabel).join(", ") || "aucune"}
            </p>
            {present.length > 0 && (
              <p>
                <span className="text-muted">Identifiants trouvés : </span>
                {present.map((c) => c.label).join(", ")}
              </p>
            )}
            <details className="rounded-lg border border-line bg-surface p-4">
              <summary className="cursor-pointer font-medium">Activer plus de sources ({missing.length} identifiants optionnels)</summary>
              <div className="mt-3 space-y-3 text-sm">
                <p>
                  Ajoute les clés voulues dans <code>~/.config/last30days/.env</code> (une par ligne, <code>NOM=valeur</code>). Les plus utiles :
                  une clé Brave Search pour le web, une clé ScrapeCreators pour TikTok/Instagram, <code>yt-dlp</code> installé pour YouTube.
                </p>
                <ul className="columns-2 gap-6 text-muted">
                  {missing.map((c) => (
                    <li key={c.key}>{c.label}</li>
                  ))}
                </ul>
              </div>
            </details>
            <p className="text-sm text-muted">
              Outils externes détectés :{" "}
              {Object.entries(d.externalCommands)
                .filter(([, ok]) => ok)
                .map(([k]) => k)
                .join(", ") || "aucun"}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
