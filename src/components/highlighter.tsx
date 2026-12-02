"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { highlightPattern } from "@/lib/highlight";

const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "SELECT", "CODE", "KBD", "BUTTON"]);
const NAME = "newsa-mots";

/** Plages de texte à surligner. Ne touche pas au DOM : React garde la main sur ses nœuds. */
function ranges(root: HTMLElement, re: RegExp): Range[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      for (let p = n.parentElement; p && p !== root; p = p.parentElement) if (SKIP.has(p.tagName)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const out: Range[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    re.lastIndex = 0;
    for (const m of (node.nodeValue ?? "").matchAll(re)) {
      const r = document.createRange();
      r.setStart(node, m.index ?? 0);
      r.setEnd(node, (m.index ?? 0) + m[0].length);
      out.push(r);
    }
  }
  return out;
}

/** Surligne les mots choisis dans Réglages, dans tout le contenu principal (API CSS Highlight). */
export function Highlighter({ terms }: { terms: string[] }) {
  const pathname = usePathname();
  useEffect(() => {
    const registry = typeof CSS !== "undefined" && "highlights" in CSS ? CSS.highlights : null;
    const re = highlightPattern(terms);
    const main = document.querySelector("main");
    if (!registry || !re || !main) {
      registry?.delete(NAME);
      return;
    }
    let scheduled = false;
    const run = () => {
      scheduled = false;
      registry.set(NAME, new Highlight(...ranges(main, re)));
    };
    // Le contenu change sans rechargement (navigation, actualisation) : on recalcule.
    const observer = new MutationObserver(() => {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(run);
      }
    });
    run();
    observer.observe(main, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      registry.delete(NAME);
    };
  }, [terms, pathname]);
  return null;
}
