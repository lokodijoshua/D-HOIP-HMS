import { describe, expect, it } from "vitest";
import { duplicateStepStatus } from "./registration-progress";

describe("duplicate review progress", () => {
  it("distinguishes no matches from skipped or failed search", () => {
    expect(
      duplicateStepStatus("registered", false, "no_matches"),
    ).toEqual({ state: "completed", label: "No matches" });
    expect(duplicateStepStatus("form", false, "failed")).toEqual({
      state: "attention",
      label: "Search failed",
    });
    expect(duplicateStepStatus("search", false, "not_checked")).toEqual({
      state: "attention",
      label: "Not checked",
    });
  });

  it("distinguishes pending, reviewed, and current duplicate review", () => {
    expect(duplicateStepStatus("form", false, "matches")).toEqual({
      state: "upcoming",
      label: "Review pending",
    });
    expect(duplicateStepStatus("duplicate", false, "matches")).toEqual({
      state: "current",
      label: "Review required",
    });
    expect(duplicateStepStatus("registered", true, "matches")).toEqual({
      state: "completed",
      label: "Reviewed",
    });
  });
});
