import { describe, expect, it } from "vitest";

import type { EngineeringCommit } from "../../../types";
import { createDevFixture, devId } from "../dev/fixture";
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

describe("dashboard display helpers", () => {
  it("computes metrics from backend statuses without recomputing validity", () => {
    const state = createDevFixture();
    state.tests[0].status = "stale";
    state.tests[1].status = "failed";
    const m = computeMetrics(state);
    expect(m.total).toBe(11);
    expect(m.valid).toBe(9);
    expect(m.stale).toBe(1);
    expect(m.failed).toBe(1);
    expect(m.validityPercent).toBe(82);
    expect(m.latestCommit?.revision).toBe(3);
  });

  it("reports version drift against a snapshot", () => {
    const state = createDevFixture();
    const index = indexState(state);
    index.components.set(devId("motor-fl"), { ...index.components.get(devId("motor-fl"))!, version: 2 });
    expect(versionDrift({ [devId("motor-fl")]: 1, [devId("battery")]: 1 }, index)).toEqual([{ componentId: devId("motor-fl"), from: 1, to: 2 }]);
  });

  it("finds the most recent commit that invalidated a test", () => {
    const state = createDevFixture();
    expect(invalidatingCommit(state, devId("t-arm"))?.id).toBe("cmt-0003");
    expect(invalidatingCommit(state, devId("t-vision"))).toBeNull();
  });

  it("only labels voice commits when the backend says so", () => {
    const base = createDevFixture().commits[0];
    expect(commitSource(base)).toBe("unknown");
    expect(commitSource({ ...base, source: "voice" } as EngineeringCommit)).toBe("voice");
  });

  it("keeps the latest run per test", () => {
    const runs = latestRunByTest([
      { id: "a", testId: "t", engineerId: "e", startedAt: "2026-01-01T10:00:00Z", componentVersions: {}, status: "passed" },
      { id: "b", testId: "t", engineerId: "e", startedAt: "2026-01-01T11:00:00Z", componentVersions: {}, status: "running" },
    ]);
    expect(runs.get("t")?.id).toBe("b");
  });

  it("formats small values", () => {
    expect(initials("Priya Shah")).toBe("PS");
    expect(initials("vineet")).toBe("VI");
    expect(formatMinutes(95)).toBe("1 h 35 min");
    expect(timeAgo("2026-01-01T10:00:00Z", Date.parse("2026-01-01T10:05:00Z"))).toBe("5m ago");
    expect(commitDeltas(createDevFixture().commits[0])).toEqual([{ componentId: devId("can-bus"), from: 1, to: 2 }]);
  });

  it("does not throw while the engine is still a placeholder", () => {
    expect(() => safeExplain(createDevFixture(), devId("motor-fl"), devId("t-auto-nav"))).not.toThrow();
  });
});
