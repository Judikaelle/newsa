import { formatDate, truncate } from "@/lib/format";
import type { PressHit } from "@/lib/presse/search";
import { ReliabilityBadge } from "./reliability-badge";

/** La presse trouvée pour une recherche : articles datés, média, badge du registre. */
export function PressList({ hits, limit = 12 }: { hits: readonly PressHit[]; limit?: number }) {
  if (!hits.length) return null;
  return (
    <section aria-labelledby="presse-brief" className="space-y-3">
      <h2 id="presse-brief" className="text-xl font-semibold">
        Dans la presse
      </h2>
      <ul className="space-y-2.5">
        {hits.slice(0, limit).map((a) => (
          <li key={a.url} className="text-sm leading-snug">
            <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-link hover:underline">
              {a.video && <span title="Vidéo">▶ </span>}
              {truncate(a.title, 130)}
            </a>
            <span className="block text-xs text-muted">
              {a.source}
              {a.published ? `, ${formatDate(a.published)}` : ""}
              <ReliabilityBadge url={a.sourceUrl ?? a.url} />
            </span>
          </li>
        ))}
      </ul>
      {hits.length > limit && <p className="text-xs text-muted">et {hits.length - limit} autres articles, donnés à Claude pour le brief</p>}
    </section>
  );
}
