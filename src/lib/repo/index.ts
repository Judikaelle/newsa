import { db } from "../db";
import { createRunsRepo } from "./runs";
import { createWatchesRepo } from "./watches";

export const runsRepo = () => createRunsRepo(db());
export const watchesRepo = () => createWatchesRepo(db());
