import type { TrainingRun } from "./types";

export const ACTIVE_STATUSES: TrainingRun["status"][] = ["queued", "running", "cancelling"];
export const isActive = (s: TrainingRun["status"]) => ACTIVE_STATUSES.includes(s);
