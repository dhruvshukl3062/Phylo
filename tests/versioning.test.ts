import { describe, expect, it } from "vitest";
import {
  assertTimestamp, captureComponentVersions, incrementVersion, StateVersionConflictError,
} from "../src/engine/versioning";
import { createInitialProjectState } from "../src/data/robot";

describe("versioning helpers", () => {
  it("uses sparse snapshots and rejects unknown component IDs", () => {
    const state = createInitialProjectState();
    expect(captureComponentVersions(state, ["battery", "imu"])).toEqual({ battery: 1, imu: 1 });
    expect(captureComponentVersions(state, [])).toEqual({});
    expect(() => captureComponentVersions(state, ["unknown"])).toThrow(/Unknown component/);
  });

  it("increments integer counters without allowing overflow or fractional versions", () => {
    expect(incrementVersion(0)).toBe(1);
    expect(incrementVersion(1)).toBe(2);
    for (const invalid of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
      expect(() => incrementVersion(invalid)).toThrow(/Cannot increment/);
    }
  });

  it("supports caller-supplied UTC timestamps with and without fractional seconds", () => {
    expect(() => assertTimestamp({ timestamp: "2026-11-28T14:00:00Z" })).not.toThrow();
    expect(() => assertTimestamp({ timestamp: "2026-11-28T14:00:00.123Z" })).not.toThrow();
    for (const timestamp of ["", "2026-13-28T14:00:00Z", "2026-11-28", "2026-11-28T09:00:00-05:00"]) {
      expect(() => assertTimestamp({ timestamp })).toThrow(/UTC timestamp/);
    }
  });

  it("provides an Error with the exact API conflict code", () => {
    const error = new StateVersionConflictError(1, 2);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe("STATE_VERSION_CONFLICT");
  });
});
