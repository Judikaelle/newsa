import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BackLink } from "@/components/back-link";
import { Markdown } from "@/components/markdown";
import { ReadingTools } from "@/components/reading-tools";
import { SafeImage } from "@/components/safe-image";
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
    <article lang="fr" className="mx-auto w-full max-w-[44rem] space-y-8 pb-16">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <BackLink fallback={back} />
        {/^https?:\/\//.test(url) && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm text-muted hover:text-ink">
            Ouvrir sur {site} ↗
          </a>
        )}
      </div>
      {reading.ok ? (
        <>
          <header className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-link">{reading.site ?? site}</p>
            <h1 className="display text-[clamp(2rem,4.5vw,3.1rem)] leading-[1.05]">{reading.title}</h1>
            <p className="text-sm text-muted">
              {[reading.byline, reading.published && formatDateTime(reading.published), `${readingMinutes(reading.markdown)} min de lecture`]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </header>
          {reading.image && (
            <figure className="-mx-4 space-y-2 sm:mx-0">
              <SafeImage src={reading.image.src} alt={reading.image.alt} className="max-h-[28rem] w-full object-cover" wrapperClassName="overflow-hidden bg-line sm:rounded-xl" />
              {reading.image.caption && <figcaption className="px-4 text-sm text-muted sm:px-0">{reading.image.caption}</figcaption>}
            </figure>
          )}
          <div className="flex justify-end border-y border-line py-2 print:hidden">
            <ReadingTools initialScale={scale} title={reading.title} />
          </div>
          {reading.partial && (
            <p className="rounded-lg bg-surface p-4 text-sm text-warn ring-1 ring-line">
              Seul le début est lisible ici (article réservé aux abonnés, ou texte court).{" "}
              <a href={reading.url} target="_blank" rel="noopener noreferrer" className="underline">
                La suite est sur {site}
              </a>
              .
            </p>
          )}
          <div className="reader">
            <Markdown>{reading.markdown}</Markdown>
          </div>
          <footer className="border-t border-line pt-4 text-sm text-muted">
            Texte extrait de{" "}
            <a href={reading.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
              {site}
            </a>{" "}
            pour ta lecture personnelle.
          </footer>
        </>
      ) : (
        <div className="space-y-4 rounded-xl border border-line bg-surface p-6">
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
