#!/usr/bin/env node
// Importe le registre de presse de Hyphe (SOURCES-PRESSE.MD, issu du registre public
// de Vera) dans config/fiabilite.json. Usage :
//   node scripts/importer-fiabilite.mjs ~/developer/knowledge-base/SOURCES-PRESSE.MD
import fs from "node:fs";
import path from "node:path";

const src = process.argv[2] ?? path.join(process.env.HOME ?? "", "developer/knowledge-base/SOURCES-PRESSE.MD");
const text = fs.readFileSync(src, "utf8");
const block = text.match(/```presse\n([\s\S]*?)```/)?.[1];
if (!block) throw new Error(`Aucun bloc \`\`\`presse dans ${src}`);

const FAMILIES = new Set(["reference", "fact-checking", "expert"]);
const domaines = {};
for (const line of block.split("\n")) {
  const cols = line.split("|").map((c) => c.trim());
  if (cols.length !== 4) continue;
  const [domaine, nom, pays, famille] = cols;
  if (!domaine || !FAMILIES.has(famille)) continue;
  domaines[domaine.toLowerCase().replace(/^www\./, "")] = { nom, pays, famille };
}
const out = {
  _source: "Registre de presse de Hyphe (SOURCES-PRESSE.MD), issu du registre public de Vera. Ne dit pas qu'une source a raison ; l'absence n'est pas une preuve de non-fiabilité.",
  _importe_le: new Date().toISOString().slice(0, 10),
  domaines,
};
const dest = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "config", "fiabilite.json");
fs.writeFileSync(dest, JSON.stringify(out, null, 2) + "\n");
console.log(`${Object.keys(domaines).length} domaines écrits dans ${dest}`);
