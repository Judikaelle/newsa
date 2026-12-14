import type { Metadata } from "next";
import Link from "next/link";
import { primaryBtn } from "@/components/ui";
import { installChecks } from "@/lib/install-check";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Installation" };

/** Premier lancement : ce qui manque sur la machine, puis où choisir ses sources et ses clés. */
export default async function InstallPage() {
  const checks = await installChecks();
  const ready = checks.every((c) => c.ok || !c.required);
  return (
    <div className="max-w-3xl space-y-10">
      <header className="space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Installation</h1>
        <p className="text-lg text-muted">Quatre étapes pour régler Newsa à ta façon. Tu peux revenir ici quand tu veux.</p>
      </header>

      <section aria-labelledby="etape1" className="space-y-4">
        <h2 id="etape1" className="text-xl font-semibold">
          1. Ce qu&apos;il faut sur ta machine
        </h2>
        <ul className="space-y-3">
          {checks.map((c) => (
            <li key={c.name} className="rounded-lg p-3 ring-1 ring-line">
              <p className="text-sm">
                <span className={c.ok ? "text-ok" : c.required ? "text-warn" : "text-muted"} aria-hidden="true">
                  {c.ok ? "✓" : c.required ? "✗" : "○"}
                </span>{" "}
                <span className="font-medium">{c.name}</span>
                {!c.required && <span className="text-muted"> · facultatif</span>}
                <span className="block text-xs text-muted">{c.detail}</span>
              </p>
              {c.fix && <code className="mt-2 block rounded bg-canvas px-2 py-1 text-xs">{c.fix}</code>}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">
          {ready ? "Tout ce qui est obligatoire est en place." : "Lance les commandes indiquées dans un terminal, dans le dossier de Newsa, puis recharge cette page."}
        </p>
      </section>

      <section aria-labelledby="etape2" className="space-y-2">
        <h2 id="etape2" className="text-xl font-semibold">
          2. Tes sources
        </h2>
        <p className="text-sm text-muted">Zones suivies, thèmes, flux de presse, subreddits, onglets du Radar et langue des briefs.</p>
        <Link href="/reglages#mes-sources" className="text-link hover:underline">
          Choisir mes sources →
        </Link>
      </section>

      <section aria-labelledby="etape3" className="space-y-2">
        <h2 id="etape3" className="text-xl font-semibold">
          3. Les clés facultatives
        </h2>
        <p className="text-sm text-muted">TikTok, Instagram, Threads, X, Bluesky, la recherche web, les votes Product Hunt. Sans elles, Newsa marche déjà.</p>
        <Link href="/reglages#cles" className="text-link hover:underline">
          Régler mes clés →
        </Link>
      </section>

      <section aria-labelledby="etape4" className="space-y-2">
        <h2 id="etape4" className="text-xl font-semibold">
          4. L&apos;IA qui rédige
        </h2>
        <p className="text-sm text-muted">Claude Code avec ton abonnement, Ollama sur ta machine, ou aucune (briefs bruts).</p>
        <Link href="/reglages#ia" className="text-link hover:underline">
          Choisir mon IA →
        </Link>
      </section>

      <Link href="/" className={primaryBtn}>
        Aller à l&apos;accueil
      </Link>
    </div>
  );
}
