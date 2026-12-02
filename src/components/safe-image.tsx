"use client";

import { useState } from "react";

/**
 * Image d'une source externe : chargée paresseusement, sans référent, et retirée
 * proprement si elle ne répond pas (plutôt qu'une icône d'image cassée).
 */
export function SafeImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={className} />
  );
}
