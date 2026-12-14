import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelRun, deleteRun, rerun, startResearch } from "@/app/actions";
import { EvidenceRail } from "@/components/evidence";
import { Markdown } from "@/components/markdown";
import { RunProgress } from "@/components/run-progress";
import { BriefQuestions } from "@/components/questions";
import { PrintButton } from "@/components/print-button";
import { AttentionChart } from "@/components/attention-chart";
import { PressList } from "@/components/press-list";
import type { PressHit } from "@/lib/presse/search";
import { ReadingTools } from "@/components/reading-tools";
import { cookies } from "next/headers";
import { parseScale, SCALE_COOKIE } from "@/lib/prefs";
import { readingMinutes, splitFollowups, tableOfContents } from "@/lib/reading";
import { config } from "@/lib/config";
import { questionsRepo } from "@/lib/questions";
import { researchProgress } from "@/lib/progress";
import { TrendsView } from "@/components/trends";
import { quietBtn, StatusTag } from "@/components/ui";
import { parseResearchJson, reportsOf } from "@/lib/engine/schema";
import { parseTrendsJson, runTitle } from "@/lib/trends/report";
import { isCancelled } from "@/lib/cancel";
import { formatDateTime } from "@/lib/format";
import { runsRepo, watchesRepo } from "@/lib/repo";
import { TERMINAL_STATUSES, type Run } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

const titleOf = (r: Run) => runTitle(r);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const run = runsRepo().get((await params).id);
  return { title: run ? titleOf(run) : "Introuvable" };
}

function Actions({ run }: { run: Run }) {
  const exportable = run.kind === "research" && run.status === "done" && Boolean(run.briefMd);
  const back = run.kind === "discover" ? "/tendances" : "/";
  const alreadyWatched = run.kind === "research" && (run.watchId !== null || watchesRepo().list().some((w) => w.topic.toLowerCase() === run.topic.toLowerCase()));
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {exportable && (
        <>
          <a href={`/api/runs/${run.id}/export`} className={quietBtn} download>
            Télécharger (.md)
          </a>
          <PrintButton />
        </>
      )}
      <form action={rerun}>
        <input type="hidden" name="id" value={run.id} />
        <button className={quietBtn}>Relancer</button>
      </form>
      {run.kind === "research" && !alreadyWatched && (
        <Link href={`/veille?topic=${encodeURIComponent(run.topic)}`} className={quietBtn}>
          Suivre ce sujet
        </Link>
      )}
      <form action={deleteRun}>
        <input type="hidden" name="id" value={run.id} />
        <input type="hidden" name="back" value={back} />
        <button className={`${quietBtn} text-muted`}>Supprimer</button>
      </form>
    </div>
  );
}

export default async function RunPage({ params }: Props) {
  const run = runsRepo().get((await params).id);
  if (!run) notFound();
  const terminal = TERMINAL_STATUSES.has(run.status);

  return (
    <article className="space-y-10">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <StatusTag status={run.status} cancelled={isCancelled(run)} />
          <span>{formatDateTime(run.createdAt)}</span>
          {run.synthProvider === "claude-code" && <span>Rédigé par Claude Code</span>}
          {run.synthProvider === "ollama" && <span>Rédigé par une IA locale (Ollama)</span>}
          {run.synthProvider === "none" && <span>Brief brut, sans IA</span>}
          {run.watchId && <Link href="/veille" className="text-link hover:underline">Sujet suivi</Link>}
        </div>
        {(!terminal || !run.briefMd) && <h1 className="display text-[clamp(2rem,4.5vw,3.2rem)]">{titleOf(run)}</h1>}
      </header>

      {!terminal && (
        <div className="space-y-6">
          <RunProgress
            id={run.id}
            initial={{
            status: run.status,
            startedAt: run.startedAt,
            log: run.log.split("\n").filter(Boolean).slice(-12),
            progress: researchProgress(run.log.split("\n"), run.status),
          }}
          />
          <form action={cancelRun}>
            <input type="hidden" name="id" value={run.id} />
            <button className={quietBtn}>{run.status === "queued" ? "Retirer de la file" : "Annuler la recherche"}</button>
          </form>
        </div>
      )}

      {isCancelled(run) && (
        <section className="max-w-2xl space-y-4">
          <p className="text-lg text-muted">Recherche annulée.</p>
          <Actions run={run} />
        </section>
      )}

      {run.status === "failed" && !isCancelled(run) && (
        <section className="max-w-2xl space-y-4">
          <p className="text-lg text-warn">La recherche n&apos;a pas abouti.</p>
          <pre className="whitespace-pre-wrap rounded-lg border border-line bg-surface p-4 text-sm">{run.error}</pre>
          <p className="text-sm text-muted">
            Vérifie le moteur et les sources dans <Link href="/reglages" className="text-link underline underline-offset-2">Réglages</Link>, puis relance.
          </p>
          <Actions run={run} />
        </section>
      )}

      {run.status === "done" && run.kind === "research" && run.reportJson && (
        <ResearchBody run={run} reportJson={run.reportJson} />
      )}

      {run.status === "done" && run.kind === "discover" && run.reportJson && (
        <>
          <TrendsView report={parseTrendsJson(run.reportJson)} />
          <Actions run={run} />
        </>
      )}
    </article>
  );
}

function Followups({ queries }: { queries: string[] }) {
  if (!queries.length) return null;
  return (
    <section aria-labelledby="plus-loin" className="max-w-[68ch] space-y-3 print:hidden">
      <h2 id="plus-loin" className="text-lg font-semibold">
        Pour aller plus loin
      </h2>
      <ul className="flex flex-wrap gap-2">
        {queries.map((q) => (
          <li key={q}>
            <form action={startResearch}>
              <input type="hidden" name="topic" value={q} />
              <input type="hidden" name="depth" value="default" />
              <button className="rounded-full px-3 py-1 text-sm ring-1 ring-line hover:ring-ink" title="Lancer cette recherche">
                {q} →
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function ReadingBar({ run, md }: { run: Run; md: string }) {
  const toc = tableOfContents(md);
  const scale = parseScale((await cookies()).get(SCALE_COOKIE)?.value);
  return (
    <div className="max-w-[68ch] space-y-3 border-b border-line pb-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-muted">{readingMinutes(md)} min de lecture</span>
        <ReadingTools initialScale={scale} title={run.topic} />
      </div>
      {toc.length > 1 && (
        <nav aria-label="Sommaire" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {toc.map((t) => (
            <a key={t.id} href={`#${t.id}`} className="text-link hover:underline">
              {t.label}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

function ResearchBody({ run, reportJson }: { run: Run; reportJson: string }) {
  const reports = reportsOf(parseResearchJson(reportJson));
  return (
    <div className="grid gap-14 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-8">
        {run.error && (
          <p className="max-w-[68ch] rounded-lg border border-line bg-surface px-4 py-3 text-sm">
            <span className="font-semibold">Brief brut affiché.</span> {run.error}
          </p>
        )}
        {run.briefMd && <ReadingBar run={run} md={splitFollowups(run.briefMd).body} />}
        {run.briefMd && <Markdown>{splitFollowups(run.briefMd).body}</Markdown>}
        {run.briefMd && <Followups queries={splitFollowups(run.briefMd).queries} />}
        <Actions run={run} />
        <div className="print:hidden"><BriefQuestions runId={run.id} questions={questionsRepo().list(run.id)} enabled={config().synthProvider !== "none"} /></div>
      </div>
      <aside className="space-y-10 xl:border-l xl:border-line xl:pl-8 print:hidden">
        <AttentionChart query={run.topic} langs={["fr", "en"]} />
        <PressList hits={run.pressJson ? (JSON.parse(run.pressJson) as PressHit[]) : []} />
        <h2 className="text-xl font-semibold">Ce qui a fait réagir</h2>
        {reports.map(({ label, report }) => (
          <EvidenceRail key={label ?? "single"} report={report} label={label} limit={reports.length > 1 ? 6 : 10} pressFound={Boolean(run.pressJson && run.pressJson !== "[]")} />
        ))}
      </aside>
    </div>
  );
}
