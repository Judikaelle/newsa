"use client";

import { BellRing, History, House, Newspaper, Radar, Settings, TrendingUp } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ThemeId } from "@/lib/prefs";
import { ThemePicker } from "./theme-picker";

/** Du plus quotidien au plus rare. */
const LINKS = [
  { href: "/", icon: House, label: "Accueil", hint: "Recherche, point du jour, ce qui monte, tes briefs" },
  { href: "/actu", icon: Newspaper, label: "Actu", hint: "Ce qui s'est passé : la presse par zone et par thème" },
  { href: "/tendances", icon: TrendingUp, label: "Tendances", hint: "Ce qui monte : presse, recherches et réseaux croisés" },
  { href: "/radar", icon: Radar, label: "Radar", hint: "GitHub, modèles IA (Ollama, Hugging Face), Papiers IA, Product Hunt, Flathub, Lobsters, Journal du Hacker, Steam : les listes brutes" },
  { href: "/veille", icon: BellRing, label: "Veille", hint: "Tes sujets suivis, relancés chaque jour ou semaine" },
  { href: "/historique", icon: History, label: "Historique", hint: "Tous tes briefs et balayages, avec recherche" },
  { href: "/reglages", icon: Settings, label: "Réglages", hint: "Sources, lecture, sauvegardes" },
] as const;

export function Nav({ theme, engineUpdate = null }: { theme: ThemeId; engineUpdate?: string | null }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/runs") : pathname.startsWith(href));
  return (
    <header className="print:hidden border-b border-line px-5 py-4 md:sticky md:top-0 md:h-dvh md:w-52 md:shrink-0 md:border-b-0 md:border-r md:px-6 md:py-12">
      <Link href="/" className="display block text-[2rem] leading-none" aria-label="Newsa, accueil">
        Newsa
      </Link>
      <p className="mt-2 hidden text-sm text-muted md:block">30 jours de conversations, classées par ce qui a fait réagir.</p>
      <nav className="mt-4 flex gap-4 md:mt-10 md:flex-col md:gap-1" aria-label="Navigation principale">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={isActive(l.href) ? "page" : undefined}
            title={l.hint}
            className="flex items-center gap-2.5 rounded-md py-1 text-[0.95rem] text-muted transition-colors hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink md:-mx-2 md:px-2 md:aria-[current=page]:bg-surface"
          >
            <l.icon aria-hidden="true" className="hidden size-[1.05rem] shrink-0 opacity-80 md:block" strokeWidth={1.75} />
            {l.label}
            {l.href === "/reglages" && engineUpdate && (
              <span className="ml-1.5 inline-block size-2 rounded-full bg-signal align-middle" title={`Moteur ${engineUpdate} disponible`} aria-label={`Moteur ${engineUpdate} disponible`} />
            )}
          </Link>
        ))}
      </nav>
      <div className="mt-10 hidden md:block">
        <ThemePicker initial={theme} />
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("newsa-raccourcis"))}
          className="mt-6 text-xs text-muted hover:text-ink"
          title="Afficher les raccourcis clavier"
        >
          Raccourcis clavier <kbd className="rounded border border-line px-1 font-mono">?</kbd>
        </button>
      </div>
    </header>
  );
}
