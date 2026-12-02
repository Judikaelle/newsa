"use client";

import { useEffect } from "react";

/** Note l'heure du passage (après quelques secondes) pour le repère « nouveau depuis ton dernier passage ». */
export function MarkVisit({ cookie, at }: { cookie: string; at: string }) {
  useEffect(() => {
    const t = setTimeout(() => {
      document.cookie = `${cookie}=${encodeURIComponent(at)}; path=/; max-age=31536000; samesite=lax`;
    }, 5000);
    return () => clearTimeout(t);
  }, [cookie, at]);
  return null;
}
