import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BackLink } from "@/components/back-link";
import { Markdown } from "@/components/markdown";
import { ReadingTools } from "@/components/reading-tools";
import { formatDateTime } from "@/lib/format";
import { firstParams } from "@/lib/params";
import { parseScale, SCALE_COOKIE } from "@/lib/prefs";
import { readArticle } from "@/lib/presse/lecture";
import { readingMinutes } from "@/lib/reading";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lecture" };

type Props = { searchParams: Promise<{ url?: string; retour?: string }> };

/** Un article de presse lu dans Newsa : le texte seul, sans publicité ni menus du site. */
export default async function ReaderPage({ searchParams }: Props) {
  const p = firstParams(await searchParams);
  const url = (p.url ?? "").slice(0, 2000);
  // Retour vers une page de Newsa seulement (jamais une adresse externe).
  const back = p.retour?.startsWith("/") && !p.retour.startsWith("//") ? p.retour : "/actu";
  const reading = await readArticle(url);
  const scale = parseScale((await cookies()).get(SCALE_COOKIE)?.value);
  const site = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "le site";
    }
  })();

  return (
    <article className="max-w-[68ch] space-y-6">
      <BackLink fallback={back} />
      {reading.ok ? (
        <>
          <header className="space-y-3">
            <h1 className="display text-[clamp(1.8rem,4vw,2.8rem)] leading-tight">{reading.title}</h1>
            <p className="text-sm text-muted">
              {[reading.site ?? site, reading.byline, reading.published && formatDateTime(reading.published)].filter(Boolean).join(" · ")}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 print:hidden">
              <span className="text-sm text-muted">
                {readingMinutes(reading.markdown)} min de lecture ·{" "}
                <a href={reading.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
                  Ouvrir sur {site} ↗
                </a>
              </span>
              <ReadingTools initialScale={scale} title={reading.title} />
            </div>
            {reading.partial && (
              <p className="rounded-lg bg-surface p-3 text-sm text-warn ring-1 ring-line">
                Seul le début est lisible ici (article réservé aux abonnés, ou texte court). La suite est sur le site.
              </p>
            )}
          </header>
          <Markdown>{reading.markdown}</Markdown>
          <p className="border-t border-line pt-4 text-sm text-muted">
            Texte extrait de{" "}
            <a href={reading.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
              {site}
            </a>{" "}
            pour ta lecture personnelle.
          </p>
        </>
      ) : (
        <div className="space-y-4 rounded-xl border border-line bg-surface p-5">
          <p>{reading.reason}</p>
          {/^https?:\/\//.test(url) && (
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
              Ouvrir l&apos;article sur {site} ↗
            </a>
          )}
        </div>
      )}
    </article>
  );
}
