import { relativeTime, truncate } from "@/lib/format";
import type { ActuStory } from "@/lib/presse/actu";
import { timeBucket } from "@/lib/presse/actu";
import { readableUrl } from "@/lib/presse/lecture";
import type { PressHit } from "@/lib/presse/search";
import { ReliabilityBadge } from "./reliability-badge";
import { SafeImage } from "./safe-image";

const isNew = (a: PressHit, lastVisit: string | null) => Boolean(lastVisit && a.published && a.published > lastVisit);

/** Lien vers l'article : lu dans Newsa quand c'est possible (mode lecture), sinon sur le site. */
const articleLink = (url: string) =>
  readableUrl(url) ? { href: `/lire?url=${encodeURIComponent(url)}` } : { href: url, target: "_blank", rel: "noopener noreferrer" };

/** Petit lien vers le site d'origine, à côté d'un article lu dans Newsa. */
function SiteLink({ url }: { url: string }) {
  if (!readableUrl(url)) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="ml-1 text-muted hover:text-ink" title="Ouvrir sur le site" aria-label="Ouvrir sur le site">
      ↗
    </a>
  );
}

function NewDot() {
  return <span className="mr-1.5 inline-block size-2 shrink-0 rounded-full bg-link align-middle" title="Nouveau depuis ton dernier passage" />;
}

/** Une histoire reprise par plusieurs rédactions : image, titre, chapô, sources. */
export function StoryCard({ s, lastVisit, big = false }: { s: ActuStory; lastVisit: string | null; big?: boolean }) {
  const image = s.articles.find((a) => a.image)?.image;
  const others = s.articles.slice(1);
  const shown = s.outlets.slice(0, 2);
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface">
      {/* En grand écran, la une occupe deux rangées : son image s'étire pour remplir la hauteur des cartes voisines. */}
      {image && (
        <SafeImage
          src={image}
          alt=""
          className={`size-full object-cover ${big ? "xl:absolute xl:inset-0" : ""}`}
          wrapperClassName={`${big ? "relative aspect-[21/9] xl:aspect-auto xl:min-h-56 xl:flex-1" : "aspect-[2/1]"} overflow-hidden bg-line`}
        />
      )}
      <div className={`flex flex-col gap-2 p-4 ${big ? "xl:flex-none" : "flex-1"}`}>
        <a {...articleLink(s.lead.url)} className="group">
          <h3 className={`${big ? "display text-[1.45rem]" : "text-[1.05rem] font-semibold"} leading-snug text-ink group-hover:underline`}>
            {isNew(s.lead, lastVisit) && <NewDot />}
            {s.title}
          </h3>
        </a>
        {s.lead.summary && s.lead.summary !== s.title && <p className="line-clamp-2 font-serif text-[0.95rem] leading-relaxed text-muted">{s.lead.summary}</p>}
        <p className="mt-auto pt-1 text-xs text-muted">
          {shown.join(", ")}
          {s.outlets.length > 2 && ` +${s.outlets.length - 2}`}
          {s.latest && ` · ${relativeTime(s.latest)}`}
          <SiteLink url={s.lead.url} />
        </p>
        {others.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted hover:text-ink">
              {others.length} autre{others.length > 1 ? "s" : ""} article{others.length > 1 ? "s" : ""}
            </summary>
            <ul className="mt-2 space-y-1.5">
              {others.map((a) => (
                <li key={a.url} className="leading-snug">
                  <a {...articleLink(a.url)} className="text-ink hover:underline">
                    {a.video && <span title="Vidéo">▶ </span>}
                    {truncate(a.title, 110)}
                  </a>
                  <span className="text-xs text-muted">
                    {" "}
                    · {a.source}
                    <ReliabilityBadge url={a.sourceUrl ?? a.url} compact />
                    <SiteLink url={a.url} />
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </article>
  );
}

/** Une ligne du fil : vignette, titre sobre, source et heure. */
export function FeedItem({ a, lastVisit }: { a: PressHit; lastVisit: string | null }) {
  return (
    <li>
      <a {...articleLink(a.url)} className="group grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2.5">
        <div className="min-w-0">
          <p className="leading-snug text-ink group-hover:underline">
            {isNew(a, lastVisit) && <NewDot />}
            {a.video && <span title="Vidéo">▶ </span>}
            {a.title}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {a.source}
            <ReliabilityBadge url={a.sourceUrl ?? a.url} compact />
            {a.published && ` · ${new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(a.published))}`}
          </p>
        </div>
        {a.image && <SafeImage src={a.image} alt="" className="h-14 w-20 rounded-md object-cover" />}
      </a>
    </li>
  );
}

/** Le fil, découpé en blocs horaires. */
export function Feed({ articles, lastVisit, limit }: { articles: readonly PressHit[]; lastVisit: string | null; limit: number }) {
  const buckets = new Map<string, PressHit[]>();
  for (const a of articles.slice(0, limit)) {
    const b = timeBucket(a.published);
    buckets.set(b, [...(buckets.get(b) ?? []), a]);
  }
  return (
    <div className="space-y-6">
      {[...buckets.entries()].map(([label, list]) => (
        <section key={label} aria-label={label}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{label}</h3>
          <ul className="divide-y divide-line">
            {list.map((a) => (
              <FeedItem key={a.url} a={a} lastVisit={lastVisit} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
