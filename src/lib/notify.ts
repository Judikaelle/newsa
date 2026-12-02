import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isCancelled } from "./cancel";
import { config } from "./config";
import { parseTrendsJson, runTitle } from "./trends/report";
import { truncate } from "./format";
import type { Run } from "./types";

export interface Notification {
  readonly title: string;
  readonly body: string;
}

/** Titre du brief (premier titre Markdown), débarrassé de la mise en forme. */
function briefHeadline(md: string | null): string | undefined {
  const line = md?.split("\n").find((l) => /^#\s+\S/.test(l));
  return line ? line.replace(/^#\s+/, "").replace(/[*_`]/g, "").trim() : undefined;
}

/** Contenu de la notification de fin d'un run, ou null s'il n'y a rien à signaler. Pure, testée. */
export function notificationFor(run: Run): Notification | null {
  if (isCancelled(run)) return null;
  const label = runTitle(run);

  if (run.status === "failed") {
    return { title: `Échec : ${truncate(label, 80)}`, body: truncate(run.error ?? "Erreur inconnue.", 200) };
  }
  if (run.status !== "done") return null;

  if (run.kind === "discover") {
    let body = "Ouvre Newsa pour voir ce qui monte.";
    try {
      const t = parseTrendsJson(run.reportJson ?? "");
      const press = t.presse?.ok ? t.presse.report.topics.map((x) => x.name) : [];
      const community = t.communaute?.ok ? t.communaute.report.results.map((x) => x.topic) : [];
      const top = [...press.slice(0, 2), ...community.slice(0, 2)].slice(0, 3);
      body = top.length ? top.join(" · ") : "Aucun sujet n'a franchi le seuil de confiance.";
    } catch {
      /* rapport illisible : message générique */
    }
    return { title: truncate(label.replace(/^Tendances : /, "Tendances prêtes : "), 90), body: truncate(body, 200) };
  }

  const prefix = run.watchId ? "Veille" : "Brief prêt";
  const headline = briefHeadline(run.briefMd) ?? "Le brief est prêt.";
  const suffix = run.synthProvider === "none" ? " (brief brut, sans IA)" : "";
  return { title: `${prefix} : ${truncate(label, 80)}`, body: truncate(headline, 200) + suffix };
}

const WAIT_MAX_MS = 12 * 3600_000;

/**
 * Notification de bureau (notify-send, libnotify). Un clic ouvre le run dans l'app.
 * Silencieux si notify-send est absent ou si NEWSA_NOTIFY=0. Ne lève jamais.
 */
export function notifyRunFinished(run: Run): void {
  const n = notificationFor(run);
  if (n) notifyDesktop(n, `/runs/${run.id}`);
}

/** Notification de bureau ; un clic ouvre `route` dans l'app. Ne lève jamais. */
export function notifyDesktop(n: Notification, route: string): void {
  try {
    if (!config().notify) return;
    const root = process.cwd();
    const pngIcon = path.join(root, "desktop", "icon.png");
    const icon = fs.existsSync(pngIcon) ? pngIcon : path.join(root, "icon.svg");
    // -A : action « default » déclenchée par un clic sur la notification ; notify-send
    // attend alors la réponse et l'écrit sur stdout.
    const child = spawn(
      "notify-send",
      ["--app-name=Newsa", `--icon=${icon}`, "--action=default=Ouvrir", "--", n.title, n.body],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    let out = "";
    child.stdout.on("data", (b: Buffer) => (out += b.toString("utf8")));
    child.on("error", () => {}); // notify-send absent (conteneur, serveur sans bureau)
    child.on("close", () => {
      clearTimeout(timer);
      if (out.trim() === "default") openInApp(route);
    });
    const timer = setTimeout(() => child.kill(), WAIT_MAX_MS);
    timer.unref();
    child.unref();
  } catch (e) {
    console.error("[newsa] notification :", e);
  }
}

/** Ouvre une page de Newsa dans la fenêtre de bureau (scripts/lancer.sh --open=…). */
function openInApp(route: string): void {
  const launcher = path.join(process.cwd(), "scripts", "lancer.sh");
  if (!fs.existsSync(launcher)) return;
  const child = spawn(launcher, [`--open=${route}`], { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}
