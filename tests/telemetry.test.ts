import { describe, expect, it } from "vitest";
import { createInitialProjectState } from "../src/data/robot";
import { applyCommit, dismissDraft, recordTelemetry } from "../src/engine";
import type { ProjectState } from "../src/types";
import { creation, deepFreeze } from "./helpers";

const seed = () => deepFreeze(createInitialProjectState());
const controller = (state: ProjectState) => state.components.find((c) => c.id === "motor-controller")!;
const staleIds = (state: ProjectState) => state.tests.filter((t) => t.status === "stale").map((t) => t.id).sort();

describe("recordTelemetry", () => {
  it("raises a pending draft when firmware differs from the record, and changes nothing else", () => {
    const state = seed();
    const result = recordTelemetry(state, { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-1"));

    expect(result.outcome).toBe("change-detected");
    expect(result.draft).toMatchObject({
      id: "draft-1", componentId: "motor-controller", changeType: "firmware", source: "firmware", parser: "telemetry",
      message: "Updated firmware on motor controller", reason: "Device reported firmware 1.2 → 1.3",
      detected: { deviceId: "motor-controller", firmware: { from: "1.2", to: "1.3" } }, fromVersion: 1, toVersion: 2,
    });
    expect(result.state.pendingDrafts).toEqual([result.draft]);
    // Telemetry alone is not a commit: no revision, no version bump, no stale tests, record unchanged.
    expect(result.state).toMatchObject({ revision: 0, stateVersion: 1, commits: [] });
    expect(controller(result.state)).toMatchObject({ version: 1, firmwareVersion: "1.2" });
    expect(staleIds(result.state)).toEqual([]);
  });

  it("treats the first report of a field as a baseline", () => {
    const result = recordTelemetry(seed(), { deviceId: "imu", firmwareVersion: "4.0.1", serial: "IMU-77" }, creation("draft-1"));
    expect(result).toMatchObject({ outcome: "baseline", draft: null });
    expect(result.state.components.find((c) => c.id === "imu")).toMatchObject({ firmwareVersion: "4.0.1", serial: "IMU-77", version: 1 });
    expect(result.state.pendingDrafts ?? []).toEqual([]);
    expect(result.state.stateVersion).toBe(1);
  });

  it("does not stack drafts for a repeated report, and writes nothing for a matching one", () => {
    const state = seed();
    const first = recordTelemetry(state, { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-1"));
    const repeat = recordTelemetry(first.state, { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-2"));
    expect(repeat.outcome).toBe("already-pending");
    expect(repeat.state).toBe(first.state);
    expect(repeat.draft?.id).toBe("draft-1");

    const unchanged = recordTelemetry(state, { deviceId: "motor-controller", firmwareVersion: "1.2", serial: "MC-0417" }, creation("draft-3"));
    expect(unchanged.outcome).toBe("unchanged");
    expect(unchanged.state).toBe(state);
  });

  it("replaces the pending draft when the device reports something newer, and withdraws it when the record matches again", () => {
    const first = recordTelemetry(seed(), { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-1"));
    const newer = recordTelemetry(first.state, { deviceId: "motor-controller", firmwareVersion: "1.4" }, creation("draft-2"));
    expect(newer.state.pendingDrafts?.map((d) => d.id)).toEqual(["draft-2"]);
    expect(newer.draft?.detected?.firmware).toEqual({ from: "1.2", to: "1.4" });

    const reverted = recordTelemetry(newer.state, { deviceId: "motor-controller", firmwareVersion: "1.2" }, creation("draft-3"));
    expect(reverted.outcome).toBe("resolved");
    expect(reverted.state.pendingDrafts).toEqual([]);
  });

  it("judges each field on its own, so a partial report never withdraws another field's draft", () => {
    const serial = recordTelemetry(seed(), { deviceId: "motor-controller", serial: "MC-0999" }, creation("draft-1"));
    // Firmware matches the record, but says nothing about the serial.
    const fwSame = recordTelemetry(serial.state, { deviceId: "motor-controller", firmwareVersion: "1.2" }, creation("draft-2"));
    expect(fwSame.outcome).toBe("already-pending");
    expect(fwSame.state.pendingDrafts?.map((d) => d.id)).toEqual(["draft-1"]);

    // A firmware difference joins the pending serial difference instead of replacing it.
    const both = recordTelemetry(serial.state, { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-3"));
    expect(both.state.pendingDrafts).toHaveLength(1);
    expect(both.draft).toMatchObject({ changeType: "replaced", detected: { firmware: { from: "1.2", to: "1.3" }, serial: { from: "MC-0417", to: "MC-0999" } } });

    // Only the field that matches again is cleared.
    const serialBack = recordTelemetry(both.state, { deviceId: "motor-controller", serial: "MC-0417" }, creation("draft-4"));
    expect(serialBack.draft?.detected).toEqual({ deviceId: "motor-controller", firmware: { from: "1.2", to: "1.3" } });
    const allBack = recordTelemetry(serialBack.state, { deviceId: "motor-controller", firmwareVersion: "1.2" }, creation("draft-5"));
    expect(allBack).toMatchObject({ outcome: "resolved", draft: null });
    expect(allBack.state.pendingDrafts).toEqual([]);
  });

  it("drafts a serial change as a part replacement", () => {
    const result = recordTelemetry(seed(), { deviceId: "Drive controller", serial: "MC-0902" }, creation("draft-1"));
    expect(result.draft).toMatchObject({
      componentId: "motor-controller", changeType: "replaced", message: "Replaced motor controller",
      detected: { deviceId: "Drive controller", serial: { from: "MC-0417", to: "MC-0902" } },
    });
  });

  it("rejects unknown devices and empty reports", () => {
    expect(() => recordTelemetry(seed(), { deviceId: "toaster", firmwareVersion: "1" }, creation("d"))).toThrow(expect.objectContaining({ code: "UNKNOWN_DEVICE" }));
    expect(() => recordTelemetry(seed(), { deviceId: "motor-controller" }, creation("d"))).toThrow(expect.objectContaining({ code: "INVALID_TELEMETRY" }));
  });
});

describe("resolving a telemetry draft", () => {
  const pending = () => recordTelemetry(seed(), { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-1")).state;

  it("confirming commits the change, records the firmware and invalidates the right tests", () => {
    const state = pending();
    const { state: next, commit } = applyCommit(
      state,
      {
        engineerId: "engineer-sam", message: "Updated firmware on motor controller", source: "firmware", draftId: "draft-1",
        changes: [{ componentId: "motor-controller", action: "firmware" }], expectedStateVersion: state.stateVersion,
      },
      creation("commit-1"),
    );
    expect(commit).toMatchObject({ revision: 1, source: "firmware", author: { id: "engineer-sam" } });
    expect(controller(next)).toMatchObject({ version: 2, firmwareVersion: "1.3", serial: "MC-0417" });
    expect(next.pendingDrafts).toEqual([]);
    expect(staleIds(next)).toEqual(["drivetrain-calibration", "motor-controller-check", "navigation-localization"]);

    // The record now matches the device, so the next report is quiet.
    expect(recordTelemetry(next, { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-2")).outcome).toBe("unchanged");
  });

  it("refuses to confirm a missing draft or one raised for another component", () => {
    const state = pending();
    const request = { engineerId: "engineer-sam", message: "x", expectedStateVersion: state.stateVersion };
    expect(() => applyCommit(state, { ...request, draftId: "nope", changes: [{ componentId: "motor-controller", action: "firmware" }] }, creation("c")))
      .toThrow(expect.objectContaining({ code: "UNKNOWN_DRAFT" }));
    expect(() => applyCommit(state, { ...request, draftId: "draft-1", changes: [{ componentId: "camera", action: "firmware" }] }, creation("c")))
      .toThrow(expect.objectContaining({ code: "DRAFT_MISMATCH" }));
  });

  it("dismissing removes the draft without a commit, and the same report raises it again", () => {
    const state = pending();
    const dismissed = dismissDraft(state, { action: "dismiss", draftId: "draft-1", engineerId: "engineer-sam", expectedStateVersion: state.stateVersion });
    expect(dismissed.state).toMatchObject({ revision: 0, commits: [], pendingDrafts: [], stateVersion: state.stateVersion + 1 });
    expect(controller(dismissed.state)).toMatchObject({ version: 1, firmwareVersion: "1.2" });
    expect(staleIds(dismissed.state)).toEqual([]);
    expect(recordTelemetry(dismissed.state, { deviceId: "motor-controller", firmwareVersion: "1.3" }, creation("draft-2")).outcome).toBe("change-detected");

    expect(() => dismissDraft(state, { action: "dismiss", draftId: "draft-1", engineerId: "engineer-sam", expectedStateVersion: 99 }))
      .toThrow(expect.objectContaining({ code: "STATE_VERSION_CONFLICT" }));
    expect(() => dismissDraft(state, { action: "dismiss", draftId: "nope", engineerId: "engineer-sam", expectedStateVersion: state.stateVersion }))
      .toThrow(expect.objectContaining({ code: "UNKNOWN_DRAFT" }));
  });
});
