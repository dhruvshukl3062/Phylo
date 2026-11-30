import { describe, expect, it } from "vitest";

import { applyCommit } from "../../../engine";
import { createInitialProjectState } from "../../../data/robot";
import type { EngineeringCommit, ProjectState } from "../../../types";
import {
  commitDeltas,
  commitSource,
  computeMetrics,
  formatMinutes,
  indexState,
  initials,
  invalidatingCommit,
  latestRunByTest,
  safeExplain,
  timeAgo,
  versionDrift,
} from "../lib";

// The shared seed robot (src/data/robot.ts) with one real engineering commit applied by the engine.
function withMotorSwap(): { state: ProjectState; commit: EngineeringCommit } {
  const seed = createInitialProjectState();
  return applyCommit(
    seed,
    {
      engineerId: seed.engineers[0].id,
      message: "Replaced front-left motor",
      changes: [{ componentId: "front-left-motor", action: "replaced" }],
      expectedStateVersion: seed.stateVersion,
    },
    { id: "commit-test-1", timestamp: "2026-01-01T10:00:00.000Z" },
  );
}

describe("dashboard display helpers on the shared seed", () => {
  it("reports metrics straight from backend statuses", () => {
    const seed = createInitialProjectState();
    const m = computeMetrics(seed);
    expect(m.total).toBe(seed.tests.length);
    expect(m.valid).toBe(seed.tests.length);
    expect(m.validityPercent).toBe(100);
    expect(m.latestCommit).toBeNull();

    const { state } = withMotorSwap();
    const after = computeMetrics(state);
    expect(after.stale).toBe(state.tests.filter((t) => t.status === "stale").length);
    expect(after.stale).toBeGreaterThan(0);
    expect(after.latestCommit?.message).toBe("Replaced front-left motor");
  });

  it("explains why a test is stale from the engine's versions", () => {
    const { state, commit } = withMotorSwap();
    const testId = commit.affectedTestIds[0];
    const test = state.tests.find((t) => t.id === testId)!;
    expect(test.status).toBe("stale");
    expect(versionDrift(test.verifiedVersions, indexState(state))).toContainEqual({ componentId: "front-left-motor", from: 1, to: 2 });
    expect(invalidatingCommit(state, testId)?.id).toBe("commit-test-1");
    expect(commitDeltas(commit)).toEqual([{ componentId: "front-left-motor", from: 1, to: 2 }]);
  });

  it("gets dependency paths from the real engine", () => {
    const { state, commit } = withMotorSwap();
    const path = safeExplain(state, "front-left-motor", commit.affectedTestIds[0]);
    expect(path?.[0]).toBe("front-left-motor");
    expect(path?.at(-1)).toBe(commit.affectedTestIds[0]);
  });

  it("only labels voice commits when the backend says so", () => {
    const { commit } = withMotorSwap();
    expect(commitSource(commit)).toBe("unknown");
    expect(commitSource({ ...commit, source: "voice" } as EngineeringCommit)).toBe("voice");
    expect(commitSource({ ...commit, source: "firmware" } as EngineeringCommit)).toBe("firmware");
    // Commits stored before the rename keep working.
    expect(commitSource({ ...commit, source: "dashboard" } as unknown as EngineeringCommit)).toBe("manual");
  });

  it("keeps the latest run per test", () => {
    const runs = latestRunByTest([
      { id: "a", testId: "t", engineerId: "e", startedAt: "2026-01-01T10:00:00Z", componentVersions: {}, status: "passed" },
      { id: "b", testId: "t", engineerId: "e", startedAt: "2026-01-01T11:00:00Z", componentVersions: {}, status: "running" },
    ]);
    expect(runs.get("t")?.id).toBe("b");
  });

  it("formats small values", () => {
    expect(initials("Priya Patel")).toBe("PP");
    expect(initials("vineet")).toBe("VI");
    expect(formatMinutes(95)).toBe("1 h 35 min");
    expect(timeAgo("2026-01-01T10:00:00Z", Date.parse("2026-01-01T10:05:00Z"))).toBe("5m ago");
  });
});
