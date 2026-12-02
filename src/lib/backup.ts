import fs from "node:fs";
import path from "node:path";
import type { DB } from "./db";

/**
 * Sauvegarde quotidienne de la base : briefs, veilles, questions, historique des
 * tendances. `VACUUM INTO` produit une copie cohérente même pendant que l'app
 * écrit (mode WAL). Une copie par jour, les 7 plus récentes sont gardées.
 *
 * Restaurer : arrêter Newsa, copier `data/sauvegardes/newsa-AAAA-MM-JJ.db` sur
 * `data/newsa.db` (et supprimer newsa.db-wal et newsa.db-shm), relancer.
 */

export const BACKUPS_KEPT = 7;
const NAME = /^newsa-(\d{4}-\d{2}-\d{2})\.db$/;

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Sauvegardes présentes, de la plus récente à la plus ancienne. */
export function listBackups(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => NAME.test(f))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

/** Fait la sauvegarde du jour si elle manque, puis élague. Renvoie le fichier créé, ou null. */
export function backupDatabase(db: DB, dir: string, now: Date = new Date(), keep = BACKUPS_KEPT): string | null {
  const file = path.join(dir, `newsa-${day(now)}.db`);
  if (fs.existsSync(file)) return null;
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.partiel`;
  fs.rmSync(tmp, { force: true });
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  fs.renameSync(tmp, file); // jamais de copie à moitié écrite sous le nom final
  for (const old of listBackups(dir).slice(keep)) fs.rmSync(path.join(dir, old), { force: true });
  return file;
}
