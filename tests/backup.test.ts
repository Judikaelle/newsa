import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { backupDatabase, listBackups } from "@/lib/backup";
import { openDatabase } from "@/lib/db";
import { createRunsRepo } from "@/lib/repo/runs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "newsa-backup-"));

describe("sauvegarde de la base", () => {
  it("copie cohérente, une par jour, lisible", () => {
    const dir = tmp();
    const db = openDatabase(path.join(dir, "newsa.db"));
    createRunsRepo(db).create({ kind: "research", topic: "Godot", options: { depth: "quick", days: 7 } });
    const out = path.join(dir, "sauvegardes");
    const day = new Date(2026, 11, 2, 9);

    const file = backupDatabase(db, out, day);
    expect(path.basename(file!)).toBe("newsa-2026-12-02.db");
    expect(backupDatabase(db, out, new Date(2026, 11, 2, 18))).toBeNull(); // déjà faite aujourd'hui

    const copy = new DatabaseSync(file!, { readOnly: true });
    expect((copy.prepare("SELECT topic FROM runs").get() as { topic: string }).topic).toBe("Godot");
    copy.close();
  });

  it("ne garde que les 7 plus récentes", () => {
    const dir = tmp();
    const db = openDatabase(path.join(dir, "newsa.db"));
    const out = path.join(dir, "sauvegardes");
    for (let d = 1; d <= 10; d++) backupDatabase(db, out, new Date(2026, 11, d, 9));
    expect(listBackups(out).map((f) => f.slice(6, 16))).toEqual([
      "2026-12-10",
      "2026-12-09",
      "2026-12-08",
      "2026-12-07",
      "2026-12-06",
      "2026-12-05",
      "2026-12-04",
    ]);
  });

  it("ignore les fichiers étrangers au dossier", () => {
    const dir = tmp();
    const out = path.join(dir, "sauvegardes");
    fs.mkdirSync(out);
    fs.writeFileSync(path.join(out, "notes.txt"), "à garder");
    const db = openDatabase(path.join(dir, "newsa.db"));
    for (let d = 1; d <= 9; d++) backupDatabase(db, out, new Date(2026, 11, d, 9));
    expect(fs.existsSync(path.join(out, "notes.txt"))).toBe(true);
  });
});
