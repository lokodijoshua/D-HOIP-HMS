export type DuplicateOutcome = "not_checked" | "no_matches" | "matches" | "failed";
export type RegistrationPhase = "search" | "form" | "duplicate" | "registered";

export type DuplicateStepStatus = {
  state: "completed" | "current" | "upcoming" | "attention";
  label: string;
};

export function duplicateStepStatus(
  phase: RegistrationPhase,
  reviewShown: boolean,
  outcome: DuplicateOutcome,
): DuplicateStepStatus {
  if (phase === "duplicate") {
    return { state: "current", label: "Review required" };
  }
  if (reviewShown) {
    return { state: "completed", label: "Reviewed" };
  }
  if (outcome === "no_matches") {
    return { state: "completed", label: "No matches" };
  }
  if (outcome === "failed") {
    return { state: "attention", label: "Search failed" };
  }
  if (outcome === "matches") {
    return { state: "upcoming", label: "Review pending" };
  }
  return { state: "attention", label: "Not checked" };
}
