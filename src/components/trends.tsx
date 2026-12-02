import { startResearch } from "@/app/actions";
import { hostOf, plural, relativeTime, sourceLabel, truncate } from "@/lib/format";
import { stateText } from "@/lib/engine/view";
import { FAILURE_STATES, type DiscoveryReport } from "@/lib/engine/schema";
import type { PressReport } from "@/lib/presse/report";
import type { Signal, TrendsReport } from "@/lib/trends/report";
import { copiesText } from "@/lib/dashboard/snapshot";
import { quietBtn, SignalBar } from "./ui";
import { ReliabilityBadge } from "./reliability-badge";

function BriefButton({ topic, days }: { topic: string; days?: number }) {
  return (
    <form action={startResearch}>
      <input type="hidden" name="topic" value={topic} />
      <input type="hidden" name="depth" value="default" />
      {days && <input type="hidden" name="days" value={days} />}
      <button className={quietBtn}>Faire un brief</button>
    </form>
  );
}

function SectionHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="mb-4 space-y-1">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="text-sm text-muted">{subtitle}</p>
    </header>
  );
}

function SignalProblem<T>({ signal, none }: { signal: Signal<T>; none: string }) {
  if (signal === null) return <p className="text-muted">{none}</p>;
  if (!signal.ok) return <p className="text-warn">Indisponible : {truncate(signal.error, 300)}</p>;
  return null;
}

/** Ce dont la presse parle : sujets repris par plusieurs rédactions. */
function PressSection({ signal }: { signal: Signal<PressReport> }) {
  const report = signal?.ok ? signal.report : null;
  const down = report?.feeds.filter((f) => !f.ok) ?? [];
  const max = Math.max(1, ...(report?.topics.map((t) => t.outlets.length) ?? []));
  return (
    <section aria-labelledby="presse">
      <SectionHeader
        title="Dans la presse"
        subtitle={
          report
            ? `Sujets repris par plusieurs rédactions, ${report.window_hours} dernières heures, ${plural(report.article_count, "article lu", "articles lus")}.`
            : "Sujets repris par plusieurs rédactions."
        }
      />
      <SignalProblem signal={signal} none="Aucun flux de presse configuré pour cette zone et ce thème." />
      {report && (
        <div className="space-y-4">
          {report.method === "mots" && report.topics.length > 0 && (
            <p className="text-sm text-muted">Regroupement automatique par mots communs (Claude indisponible) : les noms de sujets sont des titres d&apos;articles.</p>
          )}
          {down.length > 0 && (
            <p className="text-sm text-warn">Flux indisponibles : {down.map((f) => `${f.nom} (${f.error ?? "erreur"})`).join(", ")}</p>
          )}
          {report.topics.length === 0 ? (
            <p className="text-muted">Aucun sujet repris par au moins deux rédactions sur la période.</p>
          ) : (
            <ol className="divide-y divide-line border-y border-line">
              {report.topics.map((t) => (
                <li key={t.rank} className="grid gap-4 py-6 md:grid-cols-[3rem_minmax(0,1fr)_11rem]">
                  <span className="display text-4xl text-muted" aria-label={`Rang ${t.rank}`}>
                    {t.rank}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xl font-semibold leading-tight">{t.name}</h3>
                    <p className="mt-1 text-sm text-muted">Repris par {t.outlets.join(", ")}</p>
                    {t.why && <p className="mt-3 max-w-[68ch] font-serif leading-relaxed">{t.why}</p>}
                    <ul className="mt-3 space-y-1.5 border-l border-line pl-3">
                      {t.articles.slice(0, 5).map((a) => (
                        <li key={a.url} className="text-sm leading-snug">
                          <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                            {a.video && <span title="Vidéo">▶ </span>}
                            {truncate(a.title, 120)}
                          </a>
                          <span className="block text-xs text-muted">
                            {a.source}
                            {a.published ? `, ${relativeTime(a.published)}` : ""}
                            <ReliabilityBadge url={a.url} />
                          </span>
                        </li>
                      ))}
                    </ul>
                    {t.articles.length > 5 && <p className="mt-1 pl-3 text-xs text-muted">et {t.articles.length - 5} autres articles</p>}
                  </div>
                  <div className="space-y-3 md:pt-2">
                    <SignalBar value={t.outlets.length} max={max} label={`${t.outlets.length} rédactions`} />
                    <p className="text-sm text-muted">
                      {copiesText(t.outlets.length, t.independent)}, {plural(t.articles.length, "article", "articles")}
                    </p>
                    <BriefButton topic={t.name} days={7} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

/** Ce qui fait réagir : sujets qui accélèrent sur Reddit et Hacker News. */
function CommunitySection({ signal }: { signal: Signal<DiscoveryReport> }) {
  const report = signal?.ok ? signal.report : null;
  const redditViaArchive = Boolean(report?.results.some((r) => r.sources.includes("reddit")));
  // Reddit « en échec » mais présent dans les résultats : l'accès direct est bloqué et
  // le moteur s'est rabattu sur l'archive publique Arctic Shift. Ce n'est pas un trou.
  const failing = report
    ? Object.entries(report.source_status).filter(([k, s]) => FAILURE_STATES.has(s) && !(k === "reddit" && redditViaArchive))
    : [];
  const max = Math.max(1, ...(report?.results.map((r) => r.velocity_score) ?? []));
  // Lecture directe : la grandeur est en votes/points, pas une vitesse calculée par le moteur.
  const direct = (report?.feeds as { mode?: string } | null | undefined)?.mode === "direct";
  return (
    <section aria-labelledby="communautes">
      <SectionHeader
        title="Ce qui fait réagir"
        subtitle={direct ? "Publications qui montent sur Reddit et Hacker News, triées par Claude selon le thème." : "Sujets qui accélèrent sur Reddit et Hacker News, classés par vitesse de propagation."}
      />
      <SignalProblem signal={signal} none="Aucune communauté configurée pour cette zone et ce thème." />
      {report && (
        <div className="space-y-4">
          {failing.length > 0 && (
            <p className="text-sm text-warn">
              Couverture incomplète : {failing.map(([k, s]) => `${sourceLabel(k)} (${stateText(s)})`).join(", ")}
            </p>
          )}
          {redditViaArchive && FAILURE_STATES.has(report.source_status.reddit ?? "") && (
            <p className="text-sm text-muted">Reddit lu via son archive publique (Arctic Shift) : l&apos;accès direct est bloqué depuis ta connexion.</p>
          )}
          {report.results.length === 0 ? (
            <p className="text-muted">
              Aucun sujet n&apos;a franchi le seuil de confiance.
              {report.weak_signal && <> Le signal le plus proche : « {report.weak_signal} ».</>}
            </p>
          ) : (
            <ol className="divide-y divide-line border-y border-line">
              {report.results.map((r) => {
                const velocity = Math.round(r.velocity_score);
                return (
                  <li key={r.rank} className="grid gap-4 py-6 md:grid-cols-[3rem_minmax(0,1fr)_11rem]">
                    <span className="display text-4xl text-muted" aria-label={`Rang ${r.rank}`}>
                      {r.rank}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-xl font-semibold leading-tight">{r.topic}</h3>
                      <p className="mt-1 text-sm text-muted">
                        {direct ? "Publication sur " : `${r.momentum === "new-this-week" ? "Nouveau cette semaine" : "En progression"}, repris par `}
                        {r.sources.map(sourceLabel).join(", ")}
                      </p>
                      {r.why_spiking && <p className="mt-3 max-w-[68ch] font-serif leading-relaxed">{truncate(r.why_spiking, 400)}</p>}
                      {r.evidence_urls.length > 0 && (
                        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                          {r.evidence_urls.slice(0, 5).map((u) => (
                            <li key={u}>
                              <a href={u} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                                {hostOf(u) || "lien"}
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="space-y-3 md:pt-2">
                      <SignalBar value={r.velocity_score} max={max} label={direct ? `${velocity} votes` : `Vitesse de propagation : ${velocity}`} />
                      <p className="text-sm text-muted">
                        {direct
                          ? `${velocity.toLocaleString("fr-FR")} ${r.sources.includes("hackernews") ? "points" : "votes"}`
                          : `Vitesse ${velocity.toLocaleString("fr-FR")}, ${plural(r.corroboration_count, "source concordante", "sources concordantes")}`}
                      </p>
                      <BriefButton topic={r.topic} />
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

export function TrendsView({ report }: { report: TrendsReport }) {
  return (
    <div className="space-y-14">
      {report.presse !== null && <PressSection signal={report.presse} />}
      <CommunitySection signal={report.communaute} />
    </div>
  );
}
