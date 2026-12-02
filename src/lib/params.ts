/**
 * Paramètres d'URL : Next donne un tableau quand une clé est répétée (?q=a&q=b).
 * On garde la première valeur, pour que chaque page reçoive bien des chaînes. Pure, testée.
 */
export function firstParams<K extends string>(p: Partial<Record<K, string | string[] | undefined>>): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  for (const [k, v] of Object.entries(p) as Array<[K, string | string[] | undefined]>) {
    const one = Array.isArray(v) ? v[0] : v;
    if (typeof one === "string") out[k] = one;
  }
  return out;
}

/** La clé est-elle une propriété propre de l'objet (pas `toString`, `constructor`…) ? */
export function hasKey<T extends object>(obj: T, key: string | null | undefined): key is Extract<keyof T, string> {
  return typeof key === "string" && Object.hasOwn(obj, key);
}
