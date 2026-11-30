// Route tests against the in-memory store with the real engine.
import { beforeEach, describe, expect, it } from "vitest";
import type { ProjectState } from "../src/types";
import { startTest } from "../src/engine";
import { ingest } from "../src/lib/api";
import { getStore, resetMemoryStore } from "../src/lib/store";
import * as ingestRuns from "../src/app/api/ingest/test-runs/route";
import * as resetRoute from "../src/app/api/reset/route";
import * as draftsRoute from "../src/app/api/drafts/route";
import * as ingestTelemetry from "../src/app/api/ingest/telemetry/route";
import * as stateRoute from "../src/app/api/state/route";
import * as commits from "../src/app/api/commits/route";
import * as draftRoute from "../src/app/api/commits/draft/route";

export const post = (handler: (r: Request) => Promise<Response>, body: unknown, headers: Record<string, string> = {}) =>
  handler(new Request("http://x/api", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } }));
export const getState = async (): Promise<ProjectState> => (await (await stateRoute.GET()).json()).state;

beforeEach(() => {
  resetMemoryStore();
  process.env.PHYLO_STORE = "memory";
  process.env.PHYLO_ENGINEER_TOKENS = "tok-a=engineer-alex,tok-b=engineer-priya";
  process.env.PHYLO_DEMO_ENGINEER_SWITCHING = "true";
});

describe("commit source", () => {
  const commit = (source: string | undefined) =>
    post(commits.POST, {
      engineerId: "engineer-alex", message: "Replaced front-left motor", source,
      changes: [{ componentId: "front-left-motor", action: "replaced" }], expectedStateVersion: 0,
    });

  it("stores the legacy dashboard source as manual", async () => {
    expect((await commit("dashboard")).status).toBe(201);
    expect((await getState()).commits[0].source).toBe("manual");
  });

  it.each(["voice", "typed", "rig", "manual"])("accepts %s", async (source) => {
    const res = await commit(source);
    expect(res.status).toBe(201);
    expect((await res.json()).commit.source).toBe(source);
  });

  it("rejects a firmware source that confirms no telemetry draft", async () => {
    const res = await commit("firmware");
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe("INVALID_SOURCE");
  });

  it("rejects an unknown source", async () => {
    expect((await commit("telepathy")).status).toBe(400);
    expect((await getState()).stateVersion).toBe(0);
  });
});

describe("POST /api/commits/draft", () => {
  const draft = (body: object, headers?: Record<string, string>) => post(draftRoute.POST, body, headers);
  const text = "I replaced the front left motor because the bearings were damaged";

  beforeEach(() => {
    // No key: the route must work offline on the deterministic matcher.
    process.env.ANTHROPIC_API_KEY = "";
  });

  it("returns a draft and writes nothing", async () => {
    const res = await draft({ text, engineerId: "engineer-alex", source: "voice" });
    expect(res.status).toBe(200);
    expect((await res.json()).draft).toMatchObject({
      componentId: "front-left-motor", changeType: "replaced", reason: "The bearings were damaged",
      engineerId: "engineer-alex", source: "voice", fromVersion: 1, toVersion: 2,
    });
    const state = await getState();
    expect(state.stateVersion).toBe(0);
    expect(state.commits).toHaveLength(0);
    expect(state.tests.every((t) => t.status === "valid")).toBe(true);
  });

  it("honours the selected component", async () => {
    const res = await draft({ text: "swapped it out", engineerId: "engineer-alex", selectedComponentId: "camera" });
    expect((await res.json()).draft).toMatchObject({ componentId: "camera", changeType: "replaced", confidence: 1 });
  });

  it("validates input and enforces engineer identity", async () => {
    expect((await draft({ text: "  ", engineerId: "engineer-alex" })).status).toBe(400);
    expect((await draft({ text, engineerId: "engineer-nobody" })).status).toBe(403);
    process.env.PHYLO_DEMO_ENGINEER_SWITCHING = "false";
    expect((await draft({ text, engineerId: "engineer-alex" })).status).toBe(401);
    expect((await draft({ text, engineerId: "engineer-alex" }, { authorization: "Bearer tok-a" })).status).toBe(200);
  });

  it("keeps the transcript on the confirmed commit", async () => {
    const res = await post(commits.POST, {
      engineerId: "engineer-alex", message: "Replaced front-left motor", reason: "The bearings were damaged", source: "voice",
      transcript: text, changes: [{ componentId: "front-left-motor", action: "replaced" }], expectedStateVersion: 0,
    });
    expect(res.status).toBe(201);
    const state = await getState();
    expect(state.commits[0]).toMatchObject({ transcript: text, source: "voice", revision: 1 });
    expect(state.tests.filter((t) => t.status === "stale").map((t) => t.id).sort()).toEqual(["drivetrain-calibration", "navigation-localization"]);
  });
});

describe("ingestion API", () => {
  const auth = { authorization: "Bearer rig-token" };
  const runs = (body: object, headers: Record<string, string> = auth) => post(ingestRuns.POST, body, headers);
  const telemetry = (body: object, headers: Record<string, string> = auth) => post(ingestTelemetry.POST, body, headers);

  beforeEach(() => {
    process.env.PHYLO_INGEST_TOKEN = "rig-token";
    // Ingestion has its own credential and must not depend on the demo engineer switcher.
    process.env.PHYLO_DEMO_ENGINEER_SWITCHING = "false";
  });

  it("is disabled without a token and rejects a wrong one", async () => {
    const start = { action: "start", test: "Drivetrain calibration", engineerId: "engineer-priya" };
    expect((await runs(start, {})).status).toBe(401);
    expect((await runs(start, { authorization: "Bearer nope" })).status).toBe(401);
    expect((await telemetry({ deviceId: "motor-controller", firmwareVersion: "1.3" }, { authorization: "Bearer tok-a" })).status).toBe(401);
    delete process.env.PHYLO_INGEST_TOKEN;
    expect((await runs(start)).status).toBe(404);
    expect((await telemetry({ deviceId: "motor-controller", firmwareVersion: "1.3" })).status).toBe(404);
    expect((await getState()).stateVersion).toBe(0);
  });

  it("lets a rig run the demo: start on r0, hardware changes, PASS is saved but flagged", async () => {
    const started = await runs({ action: "start", test: "Drivetrain calibration", engineerId: "engineer-priya" });
    expect(started.status).toBe(201);
    const { run } = await started.json();
    expect(run).toMatchObject({ testId: "drivetrain-calibration", engineerId: "engineer-priya", status: "running", startedRevision: 0, source: "rig" });

    process.env.PHYLO_DEMO_ENGINEER_SWITCHING = "true";
    const swap = await post(commits.POST, {
      engineerId: "engineer-alex", message: "Replaced front-left motor", source: "voice",
      changes: [{ componentId: "front-left-motor", action: "replaced" }], expectedStateVersion: 1,
    });
    expect(swap.status).toBe(201);

    // The rig never sends a stateVersion or an engineer for the report.
    const reported = await runs({ action: "report", runId: run.id, result: "passed" });
    expect(reported.status).toBe(200);
    expect((await reported.json()).run).toMatchObject({
      status: "conflict", result: "passed", startedRevision: 0, completedRevision: 1, conflictingComponentIds: ["front-left-motor"],
    });
    const state = await getState();
    expect(state.tests.find((t) => t.id === "drivetrain-calibration")?.status).toBe("stale");
    expect(state.tests.filter((t) => t.status === "valid")).toHaveLength(8);
  });

  it("maps bad input to clear errors", async () => {
    expect((await runs({ action: "start", test: "Warp core check", engineerId: "engineer-priya" })).status).toBe(422);
    expect((await runs({ action: "start", test: "imu-calibration", engineerId: "engineer-nobody" })).status).toBe(422);
    expect((await runs({ action: "report", runId: "run_missing", result: "passed" })).status).toBe(422);
    expect((await runs({ action: "report", runId: "x", result: "maybe" })).status).toBe(400);
    expect((await telemetry({ deviceId: "motor-controller" })).status).toBe(400);
    expect((await telemetry({ deviceId: "toaster", firmwareVersion: "1" })).status).toBe(422);
    expect((await getState()).stateVersion).toBe(0);
  });

  it("turns differing telemetry into one pending draft and stays quiet otherwise", async () => {
    const same = await telemetry({ deviceId: "motor-controller", firmwareVersion: "1.2" });
    expect((await same.json()).outcome).toBe("unchanged");
    expect((await getState()).stateVersion).toBe(0);

    const changed = await telemetry({ deviceId: "motor-controller", firmwareVersion: "1.3" });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toMatchObject({ outcome: "change-detected", draft: { componentId: "motor-controller", source: "firmware" } });
    expect((await (await telemetry({ deviceId: "motor-controller", firmwareVersion: "1.3" })).json()).outcome).toBe("already-pending");

    const state = await getState();
    expect(state.pendingDrafts).toHaveLength(1);
    expect(state).toMatchObject({ stateVersion: 1, revision: 0, commits: [] });
    expect(state.tests.every((t) => t.status === "valid")).toBe(true);
  });

  it("retries when another writer wins the race", async () => {
    let attempts = 0;
    const res = await ingest((state) => {
      attempts += 1;
      // Simulate a dashboard commit landing between this read and the conditional write.
      if (attempts === 1) void getStore().writeIfVersion(state.stateVersion, { ...state, stateVersion: state.stateVersion + 1 });
      return startTest(state, { action: "start", testId: "imu-calibration", engineerId: "engineer-sam", expectedStateVersion: state.stateVersion }, { id: `run-${attempts}`, timestamp: "2026-11-28T14:00:00.000Z" });
    }, 201);
    expect(res.status).toBe(201);
    expect(attempts).toBe(2);
    const state = await getState();
    expect(state.stateVersion).toBe(2);
    expect(state.testRuns.map((r) => r.id)).toEqual(["run-2"]);
  });
});

describe("pending telemetry drafts over HTTP", () => {
  const pending = async () => {
    process.env.PHYLO_INGEST_TOKEN = "rig-token";
    const res = await post(ingestTelemetry.POST, { deviceId: "motor-controller", firmwareVersion: "1.3" }, { authorization: "Bearer rig-token" });
    return (await res.json()).draft as { id: string; transcript: string };
  };

  it("confirms through POST /api/commits and invalidates the right tests", async () => {
    const draft = await pending();
    const res = await post(commits.POST, {
      engineerId: "engineer-sam", message: "Updated firmware on motor controller", source: "firmware", draftId: draft.id, transcript: draft.transcript,
      changes: [{ componentId: "motor-controller", action: "firmware" }], expectedStateVersion: 1,
    });
    expect(res.status).toBe(201);
    const state = await getState();
    expect(state.pendingDrafts).toEqual([]);
    expect(state.commits[0]).toMatchObject({ source: "firmware", revision: 1 });
    expect(state.components.find((c) => c.id === "motor-controller")).toMatchObject({ firmwareVersion: "1.3", version: 2 });
    expect(state.tests.filter((t) => t.status === "stale").map((t) => t.name).sort()).toEqual(["Drivetrain calibration", "Motor controller check", "Navigation localization"]);
  });

  it("dismisses through POST /api/drafts without a commit", async () => {
    const draft = await pending();
    expect((await post(draftsRoute.POST, { action: "dismiss", draftId: draft.id, engineerId: "engineer-sam", expectedStateVersion: 0 })).status).toBe(409);
    expect((await post(draftsRoute.POST, { action: "dismiss", draftId: "nope", engineerId: "engineer-sam", expectedStateVersion: 1 })).status).toBe(422);
    const res = await post(draftsRoute.POST, { action: "dismiss", draftId: draft.id, engineerId: "engineer-sam", expectedStateVersion: 1 });
    expect(res.status).toBe(200);
    const state = await getState();
    expect(state).toMatchObject({ pendingDrafts: [], commits: [], revision: 0 });
    expect(state.tests.every((t) => t.status === "valid")).toBe(true);
  });
});

describe("demo reset", () => {
  const reset = (key = "reset-key") => resetRoute.POST(new Request("http://x/api/reset", { method: "POST", headers: { "x-phylo-reset-key": key } }));

  // The whole demo over HTTP: rig starts calibration, Alex logs the swap, rig reports PASS, telemetry raises a draft.
  async function demoPath() {
    const rig = { authorization: "Bearer rig-token" };
    const { run } = await (await post(ingestRuns.POST, { action: "start", test: "Drivetrain calibration", engineerId: "engineer-priya" }, rig)).json();
    const before = await getState();
    const swap = await post(commits.POST, {
      engineerId: "engineer-alex", message: "Replaced front-left motor", source: "typed",
      changes: [{ componentId: "front-left-motor", action: "replaced" }], expectedStateVersion: before.stateVersion,
    });
    expect(swap.status).toBe(201);
    const reported = await (await post(ingestRuns.POST, { action: "report", runId: run.id, result: "passed" }, rig)).json();
    await post(ingestTelemetry.POST, { deviceId: "motor-controller", firmwareVersion: "1.3" }, rig);
    const state = await getState();
    expect(reported.run).toMatchObject({ status: "conflict", startedRevision: 0, completedRevision: 1 });
    expect(state.revision).toBe(1);
    expect(state.tests.filter((t) => t.status === "valid")).toHaveLength(8);
    expect(state.pendingDrafts).toHaveLength(1);
    return state;
  }

  beforeEach(() => {
    process.env.PHYLO_RESET_KEY = "reset-key";
    process.env.PHYLO_INGEST_TOKEN = "rig-token";
  });

  it("restores the clean starting state, twice in a row", async () => {
    for (let round = 0; round < 2; round++) {
      const dirty = await demoPath();
      const res = await reset();
      expect(res.status).toBe(200);
      const clean = await getState();
      expect(clean).toMatchObject({ revision: 0, commits: [], testRuns: [] });
      expect(clean.pendingDrafts ?? []).toEqual([]);
      expect(clean.tests).toHaveLength(10);
      expect(clean.tests.every((t) => t.status === "valid")).toBe(true);
      expect(clean.components.every((c) => c.version === 1)).toBe(true);
      expect(clean.components.find((c) => c.id === "motor-controller")).toMatchObject({ firmwareVersion: "1.2", serial: "MC-0417" });
      expect(clean.engineers.map((e) => e.name)).toEqual(expect.arrayContaining(["Alex Chen", "Priya Patel"]));
      // Polling clients ignore older snapshots, so a reset must move stateVersion forward.
      expect(clean.stateVersion).toBe(dirty.stateVersion + 1);
    }
  });

  it("is idempotent and guarded by its key", async () => {
    expect((await reset()).status).toBe(200);
    expect((await reset()).status).toBe(200);
    expect(await getState()).toMatchObject({ revision: 0, commits: [], stateVersion: 2 });
    expect((await reset("wrong")).status).toBe(401);
    delete process.env.PHYLO_RESET_KEY;
    expect((await reset()).status).toBe(404);
  });
});
