"use client";

import { useState } from "react";

/** Vignette d'une ligne du Radar ; à défaut d'image, l'initiale du nom. */
export function RadarThumb({ src, name, wide = false }: { src: string | null | undefined; name: string; wide?: boolean }) {
  const [failed, setFailed] = useState(false);
  const box = `shrink-0 overflow-hidden rounded-md ${wide ? "h-12 w-[104px]" : "size-10"}`;
  if (!src || failed) {
    const letter = (name.split("/").at(-1) ?? name).replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "·";
    return (
      <div aria-hidden="true" className={`${box} flex items-center justify-center border border-line bg-surface font-semibold text-muted`}>
        {letter}
      </div>
    );
  }
  return (
    <div className={`${box} bg-surface`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-full w-full object-cover" />
    </div>
  );
}
