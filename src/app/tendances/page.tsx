import { firstParams, hasKey } from "@/lib/params";
import type { Metadata } from "next";
import { CostHint } from "@/components/cost-hint";
import { startDiscover } from "@/app/actions";
import { Dashboard } from "@/components/dashboard";
import { RunList } from "@/components/run-list";
import { inputCls, primaryBtn, selectCls } from "@/components/ui";
import { cookies } from "next/headers";
import Link from "next/link";
import { dashboardView, seenCookie } from "@/lib/dashboard/view";
import { runsRepo } from "@/lib/repo";
import { loadTrendsConfig, type TrendsConfig } from "@/lib/trends/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tendances" };

type Props = { searchParams: Promise<{ zone?: string; theme?: string; resume?: string }> };

function ScanForm({ cfg }: { cfg: TrendsConfig }) {
  return (
    <form action={startDiscover} className="grid max-w-3xl gap-4 rounded-xl border border-line bg-surface p-5 sm:grid-cols-2">
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Zone</span>
        <select name="zone" defaultValue="france" className={`${selectCls} w-full`}>
          {Object.entries(cfg.zones).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5">
        <span className="text-sm font-medium">Thème</span>
        <select name="theme" defaultValue="tout" className={`${selectCls} w-full`}>
          {Object.entries(cfg.themes).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="space-y-1.5 sm:col-span-2">
        <span className="text-sm font-medium">Mot-clé (facultatif)</span>
        <input name="domain" maxLength={120} placeholder="ex. retraites, IA, Ligue 1" className={inputCls} />
      </label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="shallow" defaultChecked className="mt-1 accent-[var(--link)]" />
        <span>
          Balayage rapide
          <span className="block text-muted">Pour Reddit et Hacker News : classe sur les listings seulement. Décoche pour une vérification complète de chaque sujet (bien plus long).</span>
        </span>
      </label>
      <div className="sm:col-span-2">
        <button className={primaryBtn}>Lancer le balayage</button>
        <CostHint cost={{ kind: "balayage", zone: "france", theme: "tout" }} className="mt-1" />
      </div>
      <p className="text-xs text-muted sm:col-span-2">
        {cfg.presse.length} flux de presse, {Object.keys(cfg.reddit).length} sélections de subreddits, à choisir dans{" "}
        <Link href="/reglages#mes-sources" className="text-link hover:underline">
          Réglages
        </Link>
        .
      </p>
    </form>
  );
}

export default async function TrendsPage({ searchParams }: Props) {
  const params = firstParams(await searchParams);
  let cfg: TrendsConfig | null = null;
  let cfgError: string | null = null;
  try {
    cfg = loadTrendsConfig();
  } catch (e) {
    cfgError = e instanceof Error ? e.message : String(e);
  }

  const dashZones = cfg ? Object.fromEntries(Object.keys(cfg.tableau.zones).map((z) => [z, cfg!.zones[z] ?? z])) : {};
  const zone = params.zone && params.zone in dashZones ? params.zone : (Object.keys(dashZones)[0] ?? "france");
  const theme = cfg && hasKey(cfg.themes, params.theme) ? params.theme : "tout";
  const runs = runsRepo().list({ kind: "discover", limit: 15 });

  return (
    <div className="space-y-12">
      <header className="max-w-2xl space-y-3">
        <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">Ce qui monte</h1>
        <p className="text-lg text-muted">
          Presse, recherches Google, Wikipédia, Bluesky, Mastodon, Reddit et Hacker News croisés ; en Monde, GitHub, Hugging Face, dev.to, Product Hunt et Steam nourrissent les thèmes Tech et Jeux vidéo. Un sujet présent sur plusieurs signaux
          pèse plus lourd, et chaque relevé que tu lances enrichit l&apos;historique (nouveau, en hausse, en baisse). Changer de zone ou de
          thème ne lance rien : ce sont des filtres.
        </p>
        <p className="text-sm">
          <Link href={`/actu?zone=${zone}&theme=${theme}`} className="text-link hover:underline">
            Voir ce qui s&apos;est passé (Actu){theme !== "tout" && cfg ? ` · ${cfg.themes[theme]}` : ""} →
          </Link>
        </p>
      </header>

      {cfgError && <pre className="max-w-3xl whitespace-pre-wrap rounded-lg border border-line bg-surface p-4 text-sm text-warn">{cfgError}</pre>}

      {cfg && Object.keys(dashZones).length > 0 && (
        <Dashboard view={dashboardView(zone, theme, (await cookies()).get(seenCookie(zone))?.value ?? null)} zones={dashZones} themes={cfg.themes} theme={theme} intervalHours={cfg.tableau.intervalle_heures} summaryFailed={params.resume === "echec"} />
      )}

      {cfg && (
        <details className="space-y-6">
          <summary className="cursor-pointer text-xl font-semibold">Balayage détaillé par thème</summary>
          <p className="mt-3 max-w-2xl text-muted">
            Pour creuser un thème précis : la presse du thème sur 48 h et les communautés ciblées, avec un mot-clé si besoin.
          </p>
          <div className="mt-6 space-y-10">
            <ScanForm cfg={cfg} />
            <section aria-labelledby="hist">
              <h2 id="hist" className="mb-4 text-lg font-semibold">
                Balayages précédents
              </h2>
              <RunList runs={runs} empty="Aucun balayage pour l'instant." />
            </section>
          </div>
        </details>
      )}
    </div>
  );
}
