export type ComponentVersions = Partial<Record<string, number>>;
export type VerificationStatus = "valid" | "stale" | "failed" | "pending";
export type TestRunStatus = "running" | "passed" | "failed" | "conflict";
export type TestResult = "passed" | "failed";
export type TestRunSource = "rig" | "manual";
export type DependencyPath = string[];

export interface Engineer {
  id: string;
  name: string;
  role: string;
}

export interface Component {
  id: string;
  name: string;
  category: string;
  version: number;
  description: string;
  /** Other names engineers use for this part ("FL motor"). Used to match spoken or typed changes. */
  aliases?: string[];
  /** Last firmware version and serial number recorded for this part, when a device reports them. */
  firmwareVersion?: string;
  serial?: string;
}

export interface Dependency {
  /** Upstream component ID. */
  source: string;
  /** Downstream component or verification test ID. */
  target: string;
}

export interface VerificationTest {
  id: string;
  name: string;
  description: string;
  status: VerificationStatus;
  durationMinutes: number;
  verifiedVersions: ComponentVersions;
}

export interface ComponentChange {
  componentId: string;
  action: string;
  description?: string;
}

/**
 * How a commit was captured. Drives the dashboard's source badge.
 * voice/typed: an engineer described the change. rig: a test rig reported it.
 * firmware: device telemetry raised it and an engineer confirmed. manual: picked in the UI.
 */
export type CommitSource = "voice" | "typed" | "rig" | "firmware" | "manual";
export const COMMIT_SOURCES = ["voice", "typed", "rig", "firmware", "manual"] as const satisfies readonly CommitSource[];

export interface EngineeringCommit {
  id: string;
  revision: number;
  author: Engineer;
  message: string;
  reason?: string;
  source?: CommitSource;
  /** What the engineer said or typed, kept verbatim for audit. */
  transcript?: string;
  timestamp: string;
  changes: ComponentChange[];
  affectedComponentIds: string[];
  affectedTestIds: string[];
  beforeVersions: ComponentVersions;
  afterVersions: ComponentVersions;
}

export interface TestRun {
  id: string;
  testId: string;
  engineerId: string;
  startedAt: string;
  completedAt?: string;
  componentVersions: ComponentVersions;
  status: TestRunStatus;
  conflictingComponentIds?: string[];
  /** What was reported. On a conflict the status says "conflict" and this keeps the pass or fail. */
  result?: TestResult;
  /** Project revision when the run started and when its result was reported. */
  startedRevision?: number;
  completedRevision?: number;
  /** "rig" when a test rig started the run through the ingestion API. */
  source?: TestRunSource;
}

export interface ProjectState {
  revision: number;
  stateVersion: number;
  components: Component[];
  dependencies: Dependency[];
  tests: VerificationTest[];
  testRuns: TestRun[];
  commits: EngineeringCommit[];
  engineers: Engineer[];
  /** Changes reported by device telemetry that an engineer has not confirmed or dismissed yet. */
  pendingDrafts?: CommitDraft[];
}

export interface AffectedNodes {
  affectedComponentIds: string[];
  affectedTestIds: string[];
}

export interface SimulationResult extends AffectedNodes {
  estimatedRetestMinutes: number;
  dependencyPaths: DependencyPath[];
}

export interface CommitRequest {
  engineerId: string;
  message: string;
  reason?: string;
  source?: CommitSource;
  transcript?: string;
  /** Confirms a pending telemetry draft: records what it detected and removes it, in the same write. */
  draftId?: string;
  changes: ComponentChange[];
  expectedStateVersion: number;
}

export type ChangeType = "replaced" | "adjusted" | "firmware" | "removed" | "added";
export const CHANGE_TYPES = ["replaced", "adjusted", "firmware", "removed", "added"] as const satisfies readonly ChangeType[];

/** Who filled the draft in. The engine never reads this; it is shown to the engineer. */
export type DraftParser = "llm" | "matcher" | "telemetry";

/** What a device reported that differs from the project's record. */
export interface DetectedChange {
  deviceId: string;
  firmware?: { from: string; to: string };
  serial?: { from: string; to: string };
}

/**
 * A proposed commit awaiting an engineer's confirmation. A draft never changes
 * project state: only POST /api/commits does, after the engineer confirms.
 */
export interface CommitDraft {
  /** Set only on drafts persisted in ProjectState.pendingDrafts. */
  id?: string;
  createdAt?: string;
  detected?: DetectedChange;
  /** Null when the description did not identify one component. The engineer picks it. */
  componentId: string | null;
  changeType: ChangeType;
  /** Preview only. The engine assigns the real version when the commit is applied. */
  fromVersion?: number;
  toVersion?: number;
  message: string;
  reason?: string;
  engineerId?: string;
  source: CommitSource;
  transcript: string;
  /** 0 to 1: how sure the parser is about the component. */
  confidence: number;
  parser: DraftParser;
}

export interface DraftRequest {
  text: string;
  selectedComponentId?: string;
  engineerId: string;
  source?: "voice" | "typed";
}

export interface DraftResponse {
  draft: CommitDraft;
}

export interface DismissDraftRequest {
  action: "dismiss";
  draftId: string;
  engineerId: string;
  expectedStateVersion: number;
}

export interface DismissDraftResponse extends StateResponse {
  draft: CommitDraft;
}

/** A device reporting what it is. `deviceId` is a component id or one of its aliases. */
export interface TelemetryReport {
  deviceId: string;
  firmwareVersion?: string;
  serial?: string;
}

export type TelemetryOutcome = "baseline" | "unchanged" | "change-detected" | "already-pending" | "resolved";

export interface TelemetryResponse extends StateResponse {
  outcome: TelemetryOutcome;
  draft: CommitDraft | null;
}

export interface StartTestRequest {
  action: "start";
  testId: string;
  engineerId: string;
  source?: TestRunSource;
  expectedStateVersion: number;
}

export interface CompleteTestRequest {
  action: "complete";
  runId: string;
  engineerId: string;
  result: TestResult;
  expectedStateVersion: number;
}

export type TestRequest = StartTestRequest | CompleteTestRequest;

export interface SimulateRequest {
  changes: ComponentChange[];
}

export interface StateResponse {
  state: ProjectState;
}

export interface CommitResponse extends StateResponse {
  commit: EngineeringCommit;
}

export interface SimulationResponse {
  simulation: SimulationResult;
}

export interface TestResponse extends StateResponse {
  run: TestRun;
}

export interface ApiError {
  error: string;
  code: string;
}
