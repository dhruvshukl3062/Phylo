import type { CommitDraft, Component, DetectedChange, DismissDraftRequest, ProjectState, TelemetryOutcome, TelemetryReport } from "../types";
import {
  assertCreationContext,
  assertExpectedStateVersion,
  EngineValidationError,
  incrementVersion,
  requireEngineer,
  type CreationContext,
} from "./versioning";

export interface TelemetryResult {
  /** The input state itself when the report changed nothing. */
  state: ProjectState;
  outcome: TelemetryOutcome;
  draft: CommitDraft | null;
}

function findDevice(state: ProjectState, deviceId: string): Component {
  const wanted = deviceId.trim().toLowerCase();
  const device = state.components.find((component) =>
    component.id.toLowerCase() === wanted || component.aliases?.some((alias) => alias.toLowerCase() === wanted));
  if (!device) throw new EngineValidationError("UNKNOWN_DEVICE", `No component reports as device: ${deviceId}.`);
  return device;
}

const sameDetection = (a: DetectedChange | undefined, b: DetectedChange): boolean =>
  a?.firmware?.to === b.firmware?.to && a?.serial?.to === b.serial?.to;

/**
 * Compare what a device reports with the project's record. Telemetry never changes a
 * component's version or any test: a difference only raises a pending draft that an
 * engineer confirms (an ordinary commit) or dismisses.
 *
 * - First report of a field is a baseline, not a change.
 * - A repeat of a difference that is already pending adds nothing.
 * - A report that matches the record again withdraws the pending draft.
 */
export function recordTelemetry(state: ProjectState, report: TelemetryReport, context: CreationContext): TelemetryResult {
  const firmware = report.firmwareVersion?.trim();
  const serial = report.serial?.trim();
  if (!firmware && !serial) {
    throw new EngineValidationError("INVALID_TELEMETRY", "Telemetry must report a firmware version or a serial number.");
  }
  const device = findDevice(state, report.deviceId);
  const pending = state.pendingDrafts ?? [];
  const existing = pending.filter((draft) => draft.source === "firmware" && draft.componentId === device.id);
  const others = pending.filter((draft) => !existing.includes(draft));

  const baseline: Partial<Component> = {
    ...(firmware && device.firmwareVersion === undefined ? { firmwareVersion: firmware } : {}),
    ...(serial && device.serial === undefined ? { serial } : {}),
  };
  // Each field is judged on its own. A report that omits a field says nothing about it, so a
  // difference already pending for that field carries over instead of being withdrawn.
  const prior = existing[existing.length - 1]?.detected;
  const compare = (reported: string | undefined, recorded: string | undefined, carried: { from: string; to: string } | undefined) => {
    if (!reported) return carried;
    return recorded !== undefined && recorded !== reported ? { from: recorded, to: reported } : undefined;
  };
  const firmwareChange = compare(firmware, device.firmwareVersion, prior?.firmware);
  const serialChange = compare(serial, device.serial, prior?.serial);
  const detected: DetectedChange = {
    deviceId: report.deviceId.trim(),
    ...(firmwareChange ? { firmware: firmwareChange } : {}),
    ...(serialChange ? { serial: serialChange } : {}),
  };
  const differs = detected.firmware !== undefined || detected.serial !== undefined;
  const hasBaseline = Object.keys(baseline).length > 0;

  const next = (pendingDrafts: CommitDraft[]): ProjectState => ({
    ...state,
    stateVersion: incrementVersion(state.stateVersion),
    components: hasBaseline
      ? state.components.map((component) => (component.id === device.id ? { ...component, ...baseline } : component))
      : state.components,
    pendingDrafts,
  });

  if (!differs) {
    if (existing.length > 0) return { state: next(others), outcome: "resolved", draft: null };
    if (hasBaseline) return { state: next(pending), outcome: "baseline", draft: null };
    return { state, outcome: "unchanged", draft: null };
  }

  const already = existing.find((draft) => sameDetection(draft.detected, detected));
  if (already && existing.length === 1) {
    // Same difference as before: keep the draft (and its id) even if this report also set a baseline.
    return hasBaseline ? { state: next(pending), outcome: "already-pending", draft: already } : { state, outcome: "already-pending", draft: already };
  }

  assertCreationContext(state, context);
  if (pending.some((draft) => draft.id === context.id)) {
    throw new EngineValidationError("DUPLICATE_ID", `ID already exists: ${context.id}.`);
  }
  const name = /^[A-Z][a-z-]+(\s|$)/.test(device.name) ? device.name.charAt(0).toLowerCase() + device.name.slice(1) : device.name;
  const evidence = [
    detected.firmware && `firmware ${detected.firmware.from} → ${detected.firmware.to}`,
    detected.serial && `serial ${detected.serial.from} → ${detected.serial.to}`,
  ].filter(Boolean).join(", ");
  const draft: CommitDraft = {
    id: context.id,
    createdAt: context.timestamp,
    detected,
    componentId: device.id,
    // A different serial number means a different physical part.
    changeType: detected.serial ? "replaced" : "firmware",
    fromVersion: device.version,
    toVersion: device.version + 1,
    message: detected.serial ? `Replaced ${name}` : `Updated firmware on ${name}`,
    reason: `Device reported ${evidence}`,
    source: "firmware",
    transcript: `${detected.deviceId} reported ${evidence}`,
    confidence: 1,
    parser: "telemetry",
  };
  return { state: next([...others, draft]), outcome: "change-detected", draft };
}

/** Remove a pending draft without committing. The record is unchanged, so the same report raises it again. */
export function dismissDraft(state: ProjectState, request: DismissDraftRequest): { state: ProjectState; draft: CommitDraft } {
  assertExpectedStateVersion(state, request.expectedStateVersion);
  requireEngineer(state, request.engineerId);
  const pending = state.pendingDrafts ?? [];
  const draft = pending.find((candidate) => candidate.id === request.draftId);
  if (!draft) throw new EngineValidationError("UNKNOWN_DRAFT", `No pending draft: ${request.draftId}.`);
  return {
    state: { ...state, stateVersion: incrementVersion(state.stateVersion), pendingDrafts: pending.filter((candidate) => candidate !== draft) },
    draft,
  };
}
