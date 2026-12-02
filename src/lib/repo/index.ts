import { db } from "../db";
import { createRunsRepo } from "./runs";
import { createReadingPrefsRepo } from "./reading-prefs";
import { createWatchesRepo } from "./watches";

export const runsRepo = () => createRunsRepo(db());
export const watchesRepo = () => createWatchesRepo(db());
export const readingPrefsRepo = () => createReadingPrefsRepo(db());
