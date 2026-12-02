import { firstParams } from "@/lib/params";
import type { Metadata } from "next";
import Link from "next/link";
import { createWatch, deleteWatch, runWatchNow, toggleWatch, updateWatch } from "@/app/actions";
import type { Watch } from "@/lib/types";
import { inputCls, primaryBtn, quietBtn, selectCls, StatusTag } from "@/components/ui";
import { isCancelled } from "@/lib/cancel";
import { describeSchedule, watchWindowDays, WEEKDAYS } from "@/lib/jobs/schedule";
import { formatDateTime, relativeTime } from "@/lib/format";
import { runsRepo, watchesRepo } from "@/lib/repo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Veille" };

const DEPTH_TEXT = { quick: "rapide", default: "normale", deep: "approfondie" } as const;

function ScheduleFields({ w }: { w?: Watch }) {
  return (
    <>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Fréquence</span>
        <select name="frequency" defaultValue={w?.frequency ?? "weekly"} className={`${selectCls} w-full`}>
          <option value="daily">Chaque jour</option>
          <option value="weekly">Chaque semaine</option>
        </select>
      </label>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Jour (hebdomadaire)</span>
        <select name="weekday" defaultValue={String(w?.weekday ?? 1)} className={`${selectCls} w-full`}>
          {WEEKDAYS.map((d, i) => (
            <option key={d} value={i}>
              {d.charAt(0).toUpperCase() + d.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Heure</span>
        <select name="hour" defaultValue={String(w?.hour ?? 8)} className={`${selectCls} w-full`}>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {String(h).padStart(2, "0")}h00
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Profondeur</span>
        <select name="depth" defaultValue={w?.depth ?? "default"} className={`${selectCls} w-full`}>
          <option value="quick">Rapide</option>
          <option value="default">Normale</option>
          <option value="deep">Approfondie</option>
        </select>
      </label>
    </>
  );
}

export default async function WatchPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic = "" } = firstParams(await searchParams);
  const watches = watchesRepo().list();
  const runs = runsRepo();
  const watched = new Set(watches.map((w) => w.topic.toLowerCase()));
  const suggestions = [...new Set(runs.list({ kind: "research", limit: 30 }).map((r) => r.topic))]
    .filter((t) => !watched.has(t.toLowerCase()))
    .slice(0, 6);

  return (
    <div className="space-y-14">
      <header className="max-w-2xl space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Veille</h1>
        <p className="text-lg text-muted">
          Les sujets suivis sont relancés automatiquement tant que Newsa tourne. Chaque brief signale ce qui a changé depuis le précédent.
        </p>
      </header>

      <form action={createWatch} className="grid max-w-3xl gap-4 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2">
        <label className="space-y-1.5 sm:col-span-2">
          <span className="text-sm font-medium">Sujet à suivre</span>
          <input name="topic" required minLength={2} maxLength={200} defaultValue={topic} placeholder="ex. synthèse granulaire, Bitwig vs Ableton" className={inputCls} />
        </label>
        <ScheduleFields />
        <div className="sm:col-span-2">
          <button className={primaryBtn}>Suivre ce sujet</button>
        </div>
      </form>

      <section aria-labelledby="suivis">
        <h2 id="suivis" className="mb-4 text-xl font-semibold">
          Sujets suivis
        </h2>
        {watches.length === 0 && (
          <div className="space-y-3">
            <p className="text-muted">Aucun sujet suivi. Ajoute-en un avec le formulaire ci-dessus{suggestions.length ? ", ou pars d'un de tes briefs récents :" : "."}</p>
            {suggestions.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {suggestions.map((t) => (
                  <li key={t}>
                    <Link href={`/veille?topic=${encodeURIComponent(t)}`} className="rounded-full px-3 py-1 text-sm ring-1 ring-line hover:ring-ink">
                      + {t}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <ul className="divide-y divide-line border-y border-line">
          {watches.map((w) => {
            const history = runs.list({ watchId: w.id, limit: 5 });
            const latest = history[0];
            return (
              <li key={w.id} className={`grid gap-4 py-5 md:grid-cols-[minmax(0,1fr)_auto] ${w.enabled ? "" : "opacity-60"}`}>
                <div className="min-w-0 space-y-1">
                  <p className="text-lg font-semibold">{w.topic}</p>
                  <p className="text-sm text-muted">
                    {describeSchedule(w)}, sur les {watchWindowDays(w.frequency)} derniers jours, profondeur {DEPTH_TEXT[w.depth]}.{" "}
                    {w.enabled ? <>Prochain brief {relativeTime(w.nextRunAt)}.</> : "En pause."}
                  </p>
                  {latest && (
                    <p className="flex flex-wrap items-center gap-x-3 text-sm">
                      <Link href={`/runs/${latest.id}`} className="text-link hover:underline">
                        Dernier brief du {formatDateTime(latest.createdAt)}
                      </Link>
                      <StatusTag status={latest.status} cancelled={isCancelled(latest)} />
                      {history.length > 1 && <span className="text-muted">{history.length - 1} brief(s) plus ancien(s)</span>}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-start gap-2">
                  <form action={runWatchNow}>
                    <input type="hidden" name="id" value={w.id} />
                    <button className={quietBtn}>Lancer maintenant</button>
                  </form>
                  <form action={toggleWatch}>
                    <input type="hidden" name="id" value={w.id} />
                    <button className={quietBtn}>{w.enabled ? "Mettre en pause" : "Reprendre"}</button>
                  </form>
                  <form action={deleteWatch}>
                    <input type="hidden" name="id" value={w.id} />
                    <button className={`${quietBtn} text-muted`}>Ne plus suivre</button>
                  </form>
                </div>
                <details className="md:col-span-2">
                  <summary className="cursor-pointer text-sm text-link">Modifier</summary>
                  <form action={updateWatch} className="mt-3 grid max-w-3xl gap-4 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2">
                    <input type="hidden" name="id" value={w.id} />
                    <label className="space-y-1.5 sm:col-span-2">
                      <span className="text-sm font-medium">Sujet</span>
                      <input name="topic" required minLength={2} maxLength={200} defaultValue={w.topic} className={inputCls} />
                    </label>
                    <ScheduleFields w={w} />
                    <div className="sm:col-span-2">
                      <button className={primaryBtn}>Enregistrer</button>
                    </div>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
