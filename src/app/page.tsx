import { firstParams, hasKey } from "@/lib/params";
import Link from "next/link";
import { CostHint } from "@/components/cost-hint";
import { Intensity, MomentumBadge, NewForYou, SignalPills } from "@/components/dashboard";
import { ResearchForm } from "@/components/research-form";
import { RunList } from "@/components/run-list";
import { StatusTag } from "@/components/ui";
import { cookies } from "next/headers";
import { dashboardView, seenCookie, type DashboardView } from "@/lib/dashboard/view";
import { MarkSeen } from "@/components/mark-seen";
import { leadOf } from "@/lib/reading";
import { readWeek } from "@/lib/dashboard/week";
import { db } from "@/lib/db";
import { writeWeekReview } from "@/app/actions";
import { Markdown } from "@/components/markdown";
import { MorningPoller } from "@/components/morning-poller";
import { SubmitButton } from "@/components/submit-button";
import { primaryBtn, quietBtn } from "@/components/ui";
import { startMorningPoint } from "@/app/actions";
import { morningStatus } from "@/lib/dashboard/morning";
import { dashboardStore } from "@/lib/dashboard/scheduler";
import { relativeTime } from "@/lib/format";
import { isCancelled } from "@/lib/cancel";
import { runsRepo, watchesRepo } from "@/lib/repo";
import { installIncomplete } from "@/lib/install-check";
import { userSettingsSaved } from "@/lib/user-settings";
import { config } from "@/lib/config";
import { loadTrendsConfig } from "@/lib/trends/config";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ zone?: string; semaine?: string }> };

/** Ton point du matin : bouton, avancement, puis les briefs du jour par zone. */
function MorningPoint({ zones }: { zones: Record<string, string> }) {
  const status = morningStatus();
  const store = dashboardStore();
  const today = new Date().toDateString();
  const briefs = Object.entries(zones)
    .map(([z, label]) => ({ z, label, snap: store.recentDone(z, 1)[0] }))
    .filter((b) => b.snap?.summary && new Date(b.snap.createdAt).toDateString() === today);
  return (
    <section id="point-du-matin" aria-labelledby="matin" className="space-y-4 rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="matin" className="text-xl font-semibold">
          {briefs.length ? "Ton point du jour" : "Mon point du matin"}
        </h2>
        {!status.running && (
          <form action={startMorningPoint}>
            <SubmitButton
              label={briefs.length ? "Refaire le point" : "Faire mon point du matin"}
              pending="Lancement…"
              className={briefs.length ? quietBtn : primaryBtn}
            />
            <CostHint cost={{ kind: "matin" }} className="mt-1 text-right" />
          </form>
        )}
      </div>
      {status.running && <MorningPoller initial={{ running: true, steps: status.steps }} />}
      {!status.running && !briefs.length && (
        <p className="text-sm text-muted">
          En un clic : les relevés {Object.values(zones).join(" et ")} puis leur brief rédigé, à lire en quelques minutes. Rien ne part sans ce clic.
        </p>
      )}
      {!status.running &&
        briefs.map((b) => {
          const lead = leadOf(b.snap!.summary!);
          return (
            <div key={b.z} className="space-y-2 border-t border-line pt-3">
              <p className="font-semibold">
                {b.label} <span className="text-sm font-normal text-muted">· relevé {relativeTime(b.snap!.createdAt)}</span>
              </p>
              {lead && <Markdown>{lead}</Markdown>}
              <details>
                <summary className="cursor-pointer text-sm text-link hover:underline">Lire le point complet</summary>
                <div className="mt-3">
                  <Markdown>{b.snap!.summary!}</Markdown>
                </div>
              </details>
              <Link href={`/tendances?zone=${b.z}`} className="text-sm text-link hover:underline">
                Voir le tableau {b.label}
              </Link>
            </div>
          );
        })}
    </section>
  );
}

/** Ta semaine : bilan des 7 derniers jours, rédigé à la demande. */
function WeekReview({ failed }: { failed: boolean }) {
  const week = readWeek(db());
  const lead = week ? leadOf(week.markdown) : null;
  return (
    <section id="ta-semaine" aria-labelledby="semaine" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="semaine" className="text-xl font-semibold">
          Ta semaine
        </h2>
        <form action={writeWeekReview}>
          <SubmitButton label={week ? "Refaire le bilan" : "Faire le bilan de ma semaine"} pending="Claude fait le bilan…" className={quietBtn} />
          <CostHint cost={{ kind: "semaine" }} className="mt-1 text-right" />
        </form>
      </div>
      {week ? (
        <div className="space-y-2">
          {lead && <Markdown>{lead}</Markdown>}
          <details>
            <summary className="cursor-pointer text-sm text-link hover:underline">Lire le bilan complet</summary>
            <div className="mt-3">
              <Markdown>{week.markdown}</Markdown>
            </div>
          </details>
          <p className="text-xs text-muted">Rédigé {relativeTime(week.at)}, d&apos;après tes relevés et tes briefs des 7 derniers jours.</p>
        </div>
      ) : (
        <p className="text-sm text-muted">Ce qui a dominé, ce qui est apparu, ce qui s&apos;est éteint, tes recherches : le bilan des 7 derniers jours, d&apos;après tes relevés.</p>
      )}
      {failed && <p className="text-sm text-warn">Le bilan n&apos;a pas pu être rédigé (rien cette semaine, ou Claude indisponible).</p>}
    </section>
  );
}

function TrendsTeaser({ view, zones }: { view: DashboardView; zones: Record<string, string> }) {
  const top = view.topics.slice(0, 5);
  return (
    <section aria-labelledby="monte" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="monte" className="text-xl font-semibold">
          Ce qui monte
        </h2>
        <nav aria-label="Zones" className="flex gap-1.5 text-sm">
          {Object.entries(zones).map(([id, label]) => (
            <Link
              key={id}
              href={`/?zone=${id}`}
              aria-current={id === view.zone ? "page" : undefined}
              className="rounded-full px-2.5 py-0.5 text-muted ring-1 ring-line hover:text-ink aria-[current=page]:text-ink aria-[current=page]:ring-ink"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
      {!view.snapshot ? (
        <p className="text-muted">
          Aucun relevé pour cette zone.{" "}
          <Link href={`/tendances?zone=${view.zone}`} className="text-link underline underline-offset-2">
            Lance le premier
          </Link>{" "}
          pour voir ce qui monte dans la presse, les recherches et les réseaux.
        </p>
      ) : (
        <>
          <ol className="divide-y divide-line border-y border-line">
            {top.map((t, i) => (
              <li key={t.key} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 py-3">
                <span className="display text-xl text-muted">{i + 1}</span>
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link href={`/tendances/sujet/${t.key}`} className="font-semibold leading-tight hover:underline">
                      {t.name}
                    </Link>
                    <MomentumBadge m={t.momentum} />
                    {t.newForYou && <NewForYou />}
                    <Intensity score={t.score} />
                  </div>
                  <SignalPills t={t} max={3} />
                </div>
              </li>
            ))}
          </ol>
          <MarkSeen cookie={seenCookie(view.zone)} snapshotId={view.snapshot.id} />
          <p className="text-sm text-muted">
            Relevé {relativeTime(view.snapshot.finishedAt ?? view.snapshot.createdAt)} ·{" "}
            {view.newForYouCount > 0 && (
              <span className="font-medium text-link">
                {view.newForYouCount} nouveau{view.newForYouCount > 1 ? "x" : ""} pour toi ·{" "}
              </span>
            )}
            <Link href={`/tendances?zone=${view.zone}`} className="text-link hover:underline">
              Tout le tableau ({view.topics.length} sujets)
            </Link>
          </p>
        </>
      )}
    </section>
  );
}

export default async function Home({ searchParams }: Props) {
  const params = firstParams(await searchParams);
  const runs = runsRepo().list({ kind: "research", limit: 8 });
  const watches = watchesRepo().list().filter((w) => w.enabled);
  let zones: Record<string, string> = {};
  try {
    const cfg = loadTrendsConfig();
    zones = Object.fromEntries(Object.keys(cfg.tableau.zones).map((z) => [z, cfg.zones[z] ?? z]));
  } catch {
    /* configuration illisible : signalée sur la page Tendances */
  }
  const zone = hasKey(zones, params.zone) ? params.zone : (Object.keys(zones)[0] ?? null);
  const jar = await cookies();
  const view = zone ? dashboardView(zone, "tout", jar.get(seenCookie(zone))?.value ?? null) : null;

  const firstLaunch = installIncomplete() || (!runs.length && !userSettingsSaved(config().dataDir));

  return (
    <div className="space-y-14">
      {firstLaunch && (
        <p className="rounded-xl border border-line bg-surface p-4 text-sm">
          Bienvenue dans Newsa.{" "}
          <Link href="/installation" className="text-link hover:underline">
            Vérifie l&apos;installation et choisis tes sources →
          </Link>
        </p>
      )}
      <ResearchForm />

      {Object.keys(zones).length > 0 && <MorningPoint zones={zones} />}

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-12">
          {view && <TrendsTeaser view={view} zones={zones} />}
          <WeekReview failed={params.semaine === "echec"} />
          <section aria-labelledby="recent">
            <h2 id="recent" className="mb-4 text-xl font-semibold">
              Briefs récents
            </h2>
            <RunList runs={runs} empty="Aucun brief pour l'instant. Lance une première recherche ci-dessus." />
            {runs.length >= 8 && (
              <Link href="/historique" className="mt-3 inline-block text-sm text-link hover:underline">
                Tout l&apos;historique
              </Link>
            )}
          </section>
        </div>

        <aside aria-labelledby="veilles" className="space-y-4">
          <h2 id="veilles" className="text-xl font-semibold">
            Tes veilles
          </h2>
          {watches.length ? (
            <ul className="space-y-4">
              {watches.map((w) => {
                const last = runsRepo().list({ watchId: w.id, limit: 1 })[0];
                return (
                  <li key={w.id} className="space-y-0.5">
                    <p className="font-medium">{w.topic}</p>
                    {last ? (
                      <p className="flex flex-wrap items-center gap-x-2 text-sm">
                        <Link href={`/runs/${last.id}`} className="text-link hover:underline">
                          Dernier brief {relativeTime(last.createdAt)}
                        </Link>
                        <StatusTag status={last.status} cancelled={isCancelled(last)} />
                      </p>
                    ) : (
                      <p className="text-sm text-muted">Pas encore de brief.</p>
                    )}
                    <p className="text-xs text-muted">Prochain {relativeTime(w.nextRunAt)}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              Aucun sujet suivi.{" "}
              <Link href="/veille" className="text-link underline underline-offset-2">
                Ajoute un sujet à ta veille
              </Link>{" "}
              pour recevoir un brief chaque jour ou chaque semaine.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
