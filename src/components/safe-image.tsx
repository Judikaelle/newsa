"use client";

import { useState } from "react";

/**
 * Image d'une source externe : chargée paresseusement, sans référent, et retirée
 * proprement si elle ne répond pas (plutôt qu'une icône d'image cassée).
 */
export function SafeImage({ src, alt, className, wrapperClassName }: { src: string; alt: string; className?: string; wrapperClassName?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={className} />;
  // Le cadre disparaît avec l'image : pas de bloc gris vide si elle ne charge pas.
  return wrapperClassName ? <div className={wrapperClassName}>{img}</div> : img;
}
