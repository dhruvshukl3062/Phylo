import { describe, expect, it } from "vitest";
import { createInitialProjectState } from "../src/data/robot";
import { applyCommit, completeTest, getReportedTestResult, startTest } from "../src/engine";
import { supersededLabel, verificationConflicts, indexState } from "../src/components/dashboard/lib";
import { commitRequest, creation, laterTimestamp } from "./helpers";

describe("revision-stamped test runs", () => {
  it("keeps a pass reported after a mid-run hardware change, and flags it for retest", () => {
    const seed = createInitialProjectState();
    const started = startTest(seed, { action: "start", testId: "drivetrain-calibration", engineerId: "engineer-priya", expectedStateVersion: 0 }, creation("run-1"));
    expect(started.run).toMatchObject({ startedRevision: 0, status: "running" });
    expect(started.run.completedRevision).toBeUndefined();

    const swapped = applyCommit(started.state, { ...commitRequest(started.state, "front-left-motor") }, creation("commit-1"));
    expect(swapped.state.revision).toBe(1);

    const reported = completeTest(
      swapped.state,
      { action: "complete", runId: "run-1", engineerId: "engineer-priya", result: "passed", expectedStateVersion: swapped.state.stateVersion },
      { timestamp: laterTimestamp },
    );

    // The result is saved, stamped with both revisions, and does not validate the test.
    expect(reported.run).toMatchObject({ status: "conflict", result: "passed", startedRevision: 0, completedRevision: 1, conflictingComponentIds: ["front-left-motor"] });
    expect(getReportedTestResult(reported.run)).toBe("passed");
    expect(reported.state.testRuns).toHaveLength(1);
    expect(reported.state.tests.find((t) => t.id === "drivetrain-calibration")?.status).toBe("stale");

    // The flag every dashboard shows.
    expect(supersededLabel(reported.run, reported.state.revision)).toBe("Passed on r0 · hardware now r1");
    const conflicts = verificationConflicts(reported.state, indexState(reported.state));
    expect(conflicts.map((c) => c.run.id)).toEqual(["run-1"]);
  });

  it("stamps an ordinary pass and shows no flag for it", () => {
    const seed = createInitialProjectState();
    const started = startTest(seed, { action: "start", testId: "imu-calibration", engineerId: "engineer-sam", expectedStateVersion: 0 }, creation("run-2"));
    const done = completeTest(started.state, { action: "complete", runId: "run-2", engineerId: "engineer-sam", result: "passed", expectedStateVersion: 1 }, { timestamp: laterTimestamp });
    expect(done.run).toMatchObject({ status: "passed", startedRevision: 0, completedRevision: 0 });
    expect(supersededLabel(done.run, done.state.revision)).toBeNull();
    expect(done.state.tests.find((t) => t.id === "imu-calibration")?.status).toBe("valid");
  });

  it("tracks later changes in the label and tolerates runs stored before stamping", () => {
    expect(supersededLabel({ id: "r", testId: "t", engineerId: "e", startedAt: "", componentVersions: {}, status: "conflict", result: "failed", startedRevision: 2 }, 5)).toBe(
      "Failed on r2 · hardware now r5",
    );
    expect(supersededLabel({ id: "r", testId: "t", engineerId: "e", startedAt: "", componentVersions: {}, status: "conflict" }, 5)).toBeNull();
  });
});
