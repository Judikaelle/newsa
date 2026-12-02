import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { MarkVisit } from "@/components/mark-visit";
import { ReliabilityBadge } from "@/components/reliability-badge";
import { inputCls, primaryBtn, quietBtn } from "@/components/ui";
import { startResearch } from "@/app/actions";
import { formatDateTime, relativeTime, truncate } from "@/lib/format";
import { loadActu } from "@/lib/presse/actu";
import { searchPress, type PressHit } from "@/lib/presse/search";
import { loadTrendsConfig } from "@/lib/trends/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Actu" };

type Props = { searchParams: Promise<{ zone?: string; theme?: string; q?: string; frais?: string }> };

const VISIT_COOKIE = "newsa-actu-vu";

function ArticleLine({ a, lastVisit }: { a: PressHit; lastVisit: string | null }) {
  const isNew = Boolean(lastVisit && a.published && a.published > lastVisit);
  return (
    <li className="text-sm leading-snug">
      {isNew && <span className="mr-1.5 inline-block size-2 rounded-full bg-link align-middle" title="Nouveau depuis ton dernier passage" />}
      <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
        {a.video && <span title="Vidéo">▶ </span>}
        {truncate(a.title, 140)}
      </a>
      <span className="text-xs text-muted">
        {" "}
        — {a.source}
        {a.published ? `, ${relativeTime(a.published)}` : ""}
      </span>
      <ReliabilityBadge url={a.sourceUrl ?? a.url} />
    </li>
  );
}

export default async function ActuPage({ searchParams }: Props) {
  const p = await searchParams;
  const cfg = loadTrendsConfig();
  const zone = p.zone && p.zone in cfg.zones ? p.zone : "france";
  const theme = p.theme && p.theme in cfg.themes ? p.theme : "tout";
  const q = (p.q ?? "").trim().slice(0, 120);
  const lastVisit = (await cookies()).get(VISIT_COOKIE)?.value ?? null;
  const lastVisitIso = lastVisit ? decodeURIComponent(lastVisit) : null;

  const search = q ? await searchPress(q, 30) : null;
  const actu = q ? null : await loadActu(zone, theme, p.frais === "1");
  const newCount = actu && lastVisitIso ? actu.latest.filter((a) => a.published && a.published > lastVisitIso).length : 0;

  return (
    <div className="space-y-10">
      <header className="max-w-2xl space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Actu</h1>
        <p className="text-lg text-muted">Ce qui s&apos;est passé, pas seulement ce qui buzze : la presse et Google News par zone et par thème. Instantané, sans IA.</p>
        <p className="text-sm">
          <Link href={`/tendances?zone=${zone in cfg.tableau.zones ? zone : "france"}&theme=${theme}`} className="text-link hover:underline">
            Voir ce qui monte en {cfg.zones[zone in cfg.tableau.zones ? zone : "france"]}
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
          {search.hits.length ? (
            <ul className="space-y-2.5">{search.hits.map((a) => <ArticleLine key={a.url} a={a} lastVisit={null} />)}</ul>
          ) : (
            <p className="text-muted">Aucun article trouvé.</p>
          )}
          <form action={startResearch} className="flex flex-wrap items-center gap-3 pt-2">
            <input type="hidden" name="topic" value={q} />
            <input type="hidden" name="depth" value="default" />
            <button className={quietBtn}>Faire un brief sur « {truncate(q, 40)} »</button>
            <span className="text-sm text-muted">presse et réseaux, rédigé par Claude</span>
          </form>
        </section>
      ) : (
        actu && (
          <>
            <nav aria-label="Zones" className="flex flex-wrap gap-2">
              {Object.entries(cfg.zones).map(([id, label]) => (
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
            {actu.feedErrors.length > 0 && <p className="text-xs text-warn">Indisponibles : {actu.feedErrors.join(", ")}</p>}

            <div className="grid gap-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <section aria-labelledby="histoires" className="space-y-5">
                <h2 id="histoires" className="text-xl font-semibold">
                  Les histoires du moment
                </h2>
                {actu.stories.length ? (
                  <ol className="space-y-6">
                    {actu.stories.map((s) => (
                      <li key={s.title} className="space-y-2">
                        <h3 className="font-semibold leading-snug">{s.title}</h3>
                        <p className="text-xs text-muted">
                          {s.outlets.length} rédactions{s.latest ? `, dernier article ${relativeTime(s.latest)}` : ""}
                        </p>
                        <ul className="space-y-1.5 border-l border-line pl-3">
                          {s.articles.slice(0, 4).map((a) => (
                            <ArticleLine key={a.url} a={a} lastVisit={lastVisitIso} />
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-muted">Pas d&apos;histoire reprise par plusieurs rédactions sur la période.</p>
                )}
              </section>
              <section aria-labelledby="fil" className="space-y-4">
                <h2 id="fil" className="text-xl font-semibold">
                  Toutes les dernières
                </h2>
                <ul className="space-y-2.5">
                  {actu.latest.map((a) => (
                    <ArticleLine key={a.url} a={a} lastVisit={lastVisitIso} />
                  ))}
                </ul>
                <p className="text-xs text-muted">Relevé du {formatDateTime(actu.fetchedAt)}, gardé 10 minutes.</p>
              </section>
            </div>
          </>
        )
      )}
    </div>
  );
}
