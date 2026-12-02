import { firstParams } from "@/lib/params";
import type { Metadata } from "next";
import { RunList } from "@/components/run-list";
import { inputCls, primaryBtn } from "@/components/ui";
import { plural } from "@/lib/format";
import { runsRepo } from "@/lib/repo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Historique" };

type Props = { searchParams: Promise<{ q?: string; type?: string }> };

export default async function HistoryPage({ searchParams }: Props) {
  const { q = "", type = "research" } = firstParams(await searchParams);
  const kind = type === "discover" ? "discover" : type === "all" ? undefined : "research";
  const query = q.trim().slice(0, 100);
  const runs = query ? runsRepo().search(query, { kind, limit: 200 }) : runsRepo().list({ kind, limit: 200 });

  return (
    <div className="space-y-10">
      <header className="max-w-2xl space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Historique</h1>
        <p className="text-lg text-muted">Tous tes briefs et balayages. La recherche porte sur les sujets et sur le texte des briefs.</p>
      </header>
      <form className="flex max-w-3xl flex-wrap items-center gap-3" role="search">
        <input name="q" defaultValue={query} placeholder="Rechercher : Godot, Sarkozy, retraites…" className={`${inputCls} min-w-64 flex-1`} aria-label="Rechercher" />
        <select name="type" defaultValue={type} className="rounded-lg border border-line bg-surface px-3 py-2 text-ink" aria-label="Type">
          <option value="research">Briefs</option>
          <option value="discover">Balayages de tendances</option>
          <option value="all">Tout</option>
        </select>
        <button className={primaryBtn}>Rechercher</button>
      </form>
      <section aria-live="polite" className="space-y-3">
        <p className="text-sm text-muted">
          {plural(runs.length, "résultat", "résultats")}
          {query ? ` pour « ${query} »` : ""}
          {runs.length === 200 ? " (les 200 plus récents)" : ""}
        </p>
        <RunList runs={runs} empty={query ? "Rien trouvé." : "Aucun brief pour l'instant."} />
      </section>
    </div>
  );
}
