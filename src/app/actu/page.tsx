import { firstParams, hasKey } from "@/lib/params";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { MarkVisit } from "@/components/mark-visit";
import { Feed, StoryCard } from "@/components/actu";
import { inputCls, primaryBtn, quietBtn } from "@/components/ui";
import { startResearch } from "@/app/actions";
import { formatDateTime, relativeTime, truncate } from "@/lib/format";
import { loadActu } from "@/lib/presse/actu";
import { searchPress } from "@/lib/presse/search";
import { loadTrendsConfig } from "@/lib/trends/config";
import { config } from "@/lib/config";
import { readUserSettings } from "@/lib/user-settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Actu" };

type Props = { searchParams: Promise<{ zone?: string; theme?: string; q?: string; frais?: string; plus?: string }> };

const VISIT_COOKIE = "newsa-actu-vu";

export default async function ActuPage({ searchParams }: Props) {
  const p = firstParams(await searchParams);
  const cfg = loadTrendsConfig();
  const hidden = new Set(readUserSettings(config().dataDir).zonesMasquees);
  const zones = Object.fromEntries(Object.entries(cfg.zones).filter(([z]) => !hidden.has(z)));
  const zone = hasKey(zones, p.zone) ? p.zone : (Object.keys(zones)[0] ?? "france");
  const theme = hasKey(cfg.themes, p.theme) ? p.theme : "tout";
  const q = (p.q ?? "").trim().slice(0, 120);
  const lastVisit = (await cookies()).get(VISIT_COOKIE)?.value ?? null;
  const lastVisitIso = lastVisit ? decodeURIComponent(lastVisit) : null;

  const search = q ? await searchPress(q, 30) : null;
  const actu = q ? null : await loadActu(zone, theme, p.frais === "1");
  const showAll = p.plus === "1";
  const newCount = actu && lastVisitIso ? actu.latest.filter((a) => a.published && a.published > lastVisitIso).length : 0;

  return (
    <div className="space-y-10">
      <header className="max-w-2xl space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Actu</h1>
        <p className="text-lg text-muted">Ce qui s&apos;est passé, pas seulement ce qui buzze : la presse et Google News par zone et par thème. Instantané, sans IA.</p>
        <p className="text-sm">
          <Link href={`/tendances?zone=${hasKey(cfg.tableau.zones, zone) ? zone : (Object.keys(cfg.tableau.zones)[0] ?? "france")}&theme=${theme}`} className="text-link hover:underline">
            Voir ce qui monte en {cfg.zones[hasKey(cfg.tableau.zones, zone) ? zone : (Object.keys(cfg.tableau.zones)[0] ?? "france")]}
            {theme !== "tout" ? ` · ${cfg.themes[theme]}` : ""} →
          </Link>
        </p>
      </header>

      <form role="search" className="flex max-w-3xl flex-wrap items-center gap-3">
        <input name="q" defaultValue={q} placeholder="Chercher dans l'actu : VIH guérison, budget 2027…" className={`${inputCls} min-w-64 flex-1`} aria-label="Chercher dans l'actualité" />
        <button className={primaryBtn}>Chercher</button>
      </form>

      {search ? (
        <section aria-labelledby="resultats" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="resultats" className="text-xl font-semibold">
              « {q} » dans la presse, 30 derniers jours
            </h2>
            <Link href={`/actu?zone=${zone}&theme=${theme}`} className="text-sm text-link hover:underline">
              Revenir au fil
            </Link>
          </div>
          {search.errors.length > 0 && <p className="text-sm text-warn">En partie indisponible : {search.errors.join(" ; ")}</p>}
          {search.hits.length ? <Feed articles={search.hits} lastVisit={null} limit={60} /> : <p className="text-muted">Aucun article trouvé.</p>}
          <form action={startResearch} className="flex flex-wrap items-center gap-3 pt-2">
            <input type="hidden" name="topic" value={q} />
            <input type="hidden" name="depth" value="default" />
            <button className={quietBtn}>Faire un brief sur « {truncate(q, 40)} »</button>
            <span className="text-sm text-muted">presse et réseaux, rédigé par l&apos;IA</span>
          </form>
        </section>
      ) : (
        actu && (
          <>
            <nav aria-label="Zones" className="flex flex-wrap gap-2">
              {Object.entries(zones).map(([id, label]) => (
                <Link
                  key={id}
                  href={`/actu?zone=${id}&theme=${theme}`}
                  aria-current={id === zone ? "page" : undefined}
                  className="rounded-lg border border-line px-4 py-1.5 text-sm font-medium text-muted hover:text-ink aria-[current=page]:border-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper"
                >
                  {label}
                </Link>
              ))}
            </nav>
            <nav aria-label="Thèmes" className="flex flex-wrap gap-1.5">
              {Object.entries(cfg.themes).map(([id, label]) => (
                <Link
                  key={id}
                  href={`/actu?zone=${zone}&theme=${id}`}
                  aria-current={id === theme ? "page" : undefined}
                  className="rounded-full border border-line px-3 py-1 text-sm text-muted hover:text-ink aria-[current=page]:border-signal aria-[current=page]:text-ink"
                >
                  {label}
                </Link>
              ))}
            </nav>
            <p className="text-sm text-muted">
              {actu.latest.length} articles sur {actu.hours} h, relevés {relativeTime(actu.fetchedAt)}
              {newCount > 0 && <span className="font-medium text-link"> · {newCount} nouveaux depuis ton dernier passage</span>} ·{" "}
              <Link href={`/actu?zone=${zone}&theme=${theme}&frais=1`} className="text-link hover:underline">
                actualiser
              </Link>
            </p>
            <MarkVisit cookie={VISIT_COOKIE} at={actu.fetchedAt} />
            {actu.feedErrors.length > 0 && (
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">{actu.feedErrors.length} source(s) indisponible(s)</summary>
                <p className="mt-1">{actu.feedErrors.join(", ")}</p>
              </details>
            )}

            {actu.stories.length > 0 && (
              <section aria-labelledby="une" className="space-y-4">
                <h2 id="une" className="text-xl font-semibold">
                  À la une
                </h2>
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {actu.stories.map((s, i) => (
                    <div key={s.lead.url} className={i === 0 ? "md:col-span-2 xl:col-span-2 xl:row-span-2" : ""}>
                      <StoryCard s={s} lastVisit={lastVisitIso} big={i === 0} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section aria-labelledby="fil" className="max-w-3xl space-y-4">
              <h2 id="fil" className="text-xl font-semibold">
                Le fil
              </h2>
              <Feed articles={actu.latest} lastVisit={lastVisitIso} limit={showAll ? 200 : 40} />
              {!showAll && actu.latest.length > 40 && (
                <Link href={`/actu?zone=${zone}&theme=${theme}&plus=1#fil`} className="inline-block text-sm text-link hover:underline">
                  Afficher les {actu.latest.length - 40} suivants
                </Link>
              )}
              <p className="text-xs text-muted">Relevé du {formatDateTime(actu.fetchedAt)}, gardé 10 minutes.</p>
            </section>
          </>
        )
      )}
    </div>
  );
}
