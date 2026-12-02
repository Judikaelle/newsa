"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const ROUTES: Readonly<Record<string, string>> = { a: "/", n: "/actu", t: "/tendances", r: "/radar", v: "/veille", h: "/historique" };

const HELP: ReadonlyArray<[string, string]> = [
  ["/", "Chercher"],
  ["A", "Accueil"],
  ["N", "Actu"],
  ["T", "Tendances"],
  ["R", "Radar"],
  ["V", "Veille"],
  ["H", "Historique"],
  ["?", "Afficher ou masquer cette aide"],
];

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/** Raccourcis clavier globaux (aucun ne lance de recherche ni de relevé). */
export function Shortcuts() {
  const router = useRouter();
  const pathname = usePathname();
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const focusSearch = () => {
      const input = document.querySelector<HTMLInputElement>("#topic, [role=search] input");
      if (input) {
        input.focus();
        input.select();
        return true;
      }
      return false;
    };
    if (sessionStorage.getItem("newsa-focus") === "1") {
      sessionStorage.removeItem("newsa-focus");
      focusSearch();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) {
        if (e.key === "Escape" && typing(e.target)) (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setHelp((h) => !h);
      } else if (e.key === "Escape") {
        setHelp(false);
      } else if (e.key === "/") {
        e.preventDefault();
        if (!focusSearch()) {
          sessionStorage.setItem("newsa-focus", "1");
          router.push("/");
        }
      } else {
        const route = ROUTES[e.key.toLowerCase()];
        if (route) {
          e.preventDefault();
          router.push(route);
        }
      }
    };
    const onToggle = () => setHelp((h) => !h);
    window.addEventListener("keydown", onKey);
    window.addEventListener("newsa-raccourcis", onToggle);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("newsa-raccourcis", onToggle);
    };
  }, [router, pathname]);

  if (!help) return null;
  return (
    <div role="dialog" aria-label="Raccourcis clavier" className="fixed bottom-6 right-6 z-50 w-64 rounded-xl border border-line bg-surface p-4 shadow-lg print:hidden">
      <p className="mb-2 font-semibold">Raccourcis clavier</p>
      <dl className="grid grid-cols-[2.5rem_1fr] gap-y-1 text-sm">
        {HELP.map(([k, label]) => (
          <div key={k} className="contents">
            <dt>
              <kbd className="rounded border border-line px-1.5 py-0.5 font-mono text-xs">{k}</kbd>
            </dt>
            <dd className="text-muted">{label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
