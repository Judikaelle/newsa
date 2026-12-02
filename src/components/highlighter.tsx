"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { highlightPattern } from "@/lib/highlight";

const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "SELECT", "MARK", "CODE", "KBD", "BUTTON"]);

function apply(root: HTMLElement, re: RegExp) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      for (let p = n.parentElement; p && p !== root; p = p.parentElement) if (SKIP.has(p.tagName)) return NodeFilter.FILTER_REJECT;
      re.lastIndex = 0;
      return re.test(n.nodeValue ?? "") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const text = node.nodeValue ?? "";
    const frag = document.createDocumentFragment();
    let last = 0;
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const i = m.index ?? 0;
      if (i > last) frag.append(text.slice(last, i));
      const mark = document.createElement("mark");
      mark.dataset.hl = "1";
      mark.className = "rounded-sm bg-signal-soft px-0.5 text-ink";
      mark.textContent = m[0];
      frag.append(mark);
      last = i + m[0].length;
    }
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

/** Surligne les mots choisis dans Réglages, dans tout le contenu principal. */
export function Highlighter({ terms }: { terms: string[] }) {
  const pathname = usePathname();
  useEffect(() => {
    const re = highlightPattern(terms);
    const main = document.querySelector("main");
    if (!re || !main) return;
    let scheduled = false;
    const run = () => {
      scheduled = false;
      observer.disconnect();
      apply(main, re);
      observer.observe(main, { childList: true, subtree: true, characterData: true });
    };
    // Le contenu change sans rechargement (navigation, actualisation) : on resurligne.
    const observer = new MutationObserver(() => {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(run);
      }
    });
    run();
    return () => observer.disconnect();
  }, [terms, pathname]);
  return null;
}
