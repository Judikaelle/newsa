"use client";

import { useEffect } from "react";

/**
 * Note le passage sur une zone (le relevé affiché devient « vu ») après quelques
 * secondes : les repères « Nouveau pour toi » restent visibles le temps de les lire,
 * et disparaissent à la visite suivante.
 */
export function MarkSeen({ cookie, snapshotId }: { cookie: string; snapshotId: string }) {
  useEffect(() => {
    const t = setTimeout(() => {
      document.cookie = `${cookie}=${snapshotId}; path=/; max-age=31536000; samesite=lax`;
    }, 5000);
    return () => clearTimeout(t);
  }, [cookie, snapshotId]);
  return null;
}
