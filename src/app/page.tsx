import Link from "next/link";
import { Intensity, MomentumBadge, NewForYou, SignalPills } from "@/components/dashboard";
import { ResearchForm } from "@/components/research-form";
import { RunList } from "@/components/run-list";
import { StatusTag } from "@/components/ui";
import { cookies } from "next/headers";
import { dashboardView, seenCookie, type DashboardView } from "@/lib/dashboard/view";
import { MarkSeen } from "@/components/mark-seen";
import { relativeTime } from "@/lib/format";
import { isCancelled } from "@/lib/cancel";
import { runsRepo, watchesRepo } from "@/lib/repo";
import { loadTrendsConfig } from "@/lib/trends/config";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ zone?: string }> };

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
                    <Link href={`/tendances?zone=${view.zone}`} className="font-semibold leading-tight hover:underline">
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
  const params = await searchParams;
  const runs = runsRepo().list({ kind: "research", limit: 8 });
  const watches = watchesRepo().list().filter((w) => w.enabled);
  let zones: Record<string, string> = {};
  try {
    const cfg = loadTrendsConfig();
    zones = Object.fromEntries(Object.keys(cfg.tableau.zones).map((z) => [z, cfg.zones[z] ?? z]));
  } catch {
    /* configuration illisible : signalée sur la page Tendances */
  }
  const zone = params.zone && params.zone in zones ? params.zone : (Object.keys(zones)[0] ?? null);
  const jar = await cookies();
  const view = zone ? dashboardView(zone, "tout", jar.get(seenCookie(zone))?.value ?? null) : null;

  return (
    <div className="space-y-14">
      <ResearchForm />

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-12">
          {view && <TrendsTeaser view={view} zones={zones} />}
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
