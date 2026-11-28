// Backend route tests against the in-memory store. The engine is replaced by a tiny fake here
// (it is still a placeholder); these tests cover HTTP, validation, auth and concurrency, not engine logic.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommitRequest, CompleteTestRequest, ProjectState, StartTestRequest } from "../types";
import { resetMemoryStore } from "./store";
import * as stateRoute from "../app/api/state/route";
import * as commits from "../app/api/commits/route";
import * as tests from "../app/api/tests/route";
import * as simulate from "../app/api/simulate/route";

vi.mock("../engine", () => {
  const bump = (s: ProjectState, expected: number): ProjectState => {
    if (s.stateVersion !== expected) throw Object.assign(new Error("conflict"), { code: "STATE_VERSION_CONFLICT" });
    return { ...structuredClone(s), stateVersion: s.stateVersion + 1 };
  };
  return {
    applyCommit(s: ProjectState, r: CommitRequest, ctx: { id: string; timestamp: string }) {
      const state = bump(s, r.expectedStateVersion);
      state.revision += 1;
      const ids = r.changes.map((c) => c.componentId);
      if (ids.some((id) => !state.components.find((c) => c.id === id))) throw new Error("Unknown component");
      for (const c of state.components) if (ids.includes(c.id)) c.version += 1;
      const commit = {
        id: ctx.id, revision: state.revision, author: state.engineers.find((e) => e.id === r.engineerId)!,
        message: r.message, timestamp: ctx.timestamp, changes: r.changes, affectedComponentIds: ids,
        affectedTestIds: [], beforeVersions: {}, afterVersions: {},
      };
      state.commits.push(commit);
      return { state, commit };
    },
    startTest(s: ProjectState, r: StartTestRequest, ctx: { id: string; timestamp: string }) {
      const state = bump(s, r.expectedStateVersion);
      const run = { id: ctx.id, testId: r.testId, engineerId: r.engineerId, startedAt: ctx.timestamp, componentVersions: {}, status: "running" as const };
      state.testRuns.push(run);
      return { state, run };
    },
    completeTest(s: ProjectState, r: CompleteTestRequest, ctx: { timestamp: string }) {
      const state = bump(s, r.expectedStateVersion);
      const run = state.testRuns.find((x) => x.id === r.runId)!;
      Object.assign(run, { status: r.result, completedAt: ctx.timestamp });
      return { state, run };
    },
    simulateCommit: () => ({ affectedComponentIds: ["front-left-motor"], affectedTestIds: [], estimatedRetestMinutes: 45, dependencyPaths: [] }),
  };
});


const post = (handler: (r: Request) => Promise<Response>, body: unknown, headers: Record<string, string> = {}) =>
  handler(new Request("http://x/api", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } }));
const getState = async (): Promise<ProjectState> => (await (await stateRoute.GET()).json()).state;
const commit = (expectedStateVersion: number, headers?: Record<string, string>, engineerId = "engineer-priya") =>
  post(commits.POST, { engineerId, message: "Replace FL motor", changes: [{ componentId: "front-left-motor", action: "replace" }], expectedStateVersion }, headers);

beforeEach(() => {
  resetMemoryStore();
  process.env.PHYLO_STORE = "memory";
  process.env.PHYLO_ENGINEER_TOKENS = "tok-a=engineer-alex,tok-b=engineer-priya";
  process.env.PHYLO_DEMO_ENGINEER_SWITCHING = "false";
});

describe("backend API", () => {
  it("serves the seed state", async () => {
    const s = await getState();
    expect(s.stateVersion).toBe(0);
    expect(s.engineers.length).toBeGreaterThan(0);
  });

  it("persists a commit and rejects a stale expectedStateVersion with 409", async () => {
    const ok = await commit(0, { authorization: "Bearer tok-b" });
    expect(ok.status).toBe(201);
    expect((await getState()).stateVersion).toBe(1);

    const stale = await commit(0, { authorization: "Bearer tok-b" });
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("STATE_VERSION_CONFLICT");
    expect((await getState()).commits).toHaveLength(1);
  });

  it("lets exactly one of two concurrent writers win", async () => {
    const results = await Promise.all([commit(0, { authorization: "Bearer tok-b" }), commit(0, { authorization: "Bearer tok-b" })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await getState()).commits).toHaveLength(1);
  });

  it("starts and completes a test", async () => {
    const start = await post(tests.POST, { action: "start", testId: "drivetrain-calibration", engineerId: "engineer-alex", expectedStateVersion: 0 }, { authorization: "Bearer tok-a" });
    expect(start.status).toBe(201);
    const { run } = await start.json();
    const done = await post(tests.POST, { action: "complete", runId: run.id, engineerId: "engineer-alex", result: "passed", expectedStateVersion: 1 }, { authorization: "Bearer tok-a" });
    expect(done.status).toBe(200);
    expect((await done.json()).run.status).toBe("passed");
  });

  it("never persists simulations", async () => {
    const res = await post(simulate.POST, { changes: [{ componentId: "front-left-motor", action: "replace" }] });
    expect(res.status).toBe(200);
    expect((await res.json()).simulation.estimatedRetestMinutes).toBe(45);
    expect((await getState()).stateVersion).toBe(0);
  });

  it("enforces engineer identity", async () => {
    expect((await commit(0)).status).toBe(401);
    expect((await commit(0, { authorization: "Bearer nope" })).status).toBe(401);
    expect((await commit(0, { authorization: "Bearer tok-a" })).status).toBe(403); // token is engineer-alex, body says engineer-priya
    process.env.PHYLO_DEMO_ENGINEER_SWITCHING = "true";
    expect((await commit(0, {}, "engineer-nobody")).status).toBe(403);
    expect((await commit(0)).status).toBe(201);
    expect((await getState()).stateVersion).toBe(1);
  });

  it("validates bodies and maps engine rejections", async () => {
    expect((await post(commits.POST, { engineerId: "engineer-priya" })).status).toBe(400);
    expect((await post(tests.POST, { action: "explode" })).status).toBe(400);
    const bad = await post(commits.POST, { engineerId: "engineer-priya", message: "x", changes: [{ componentId: "warp-drive", action: "add" }], expectedStateVersion: 0 }, { authorization: "Bearer tok-b" });
    expect(bad.status).toBe(422);
    expect((await getState()).stateVersion).toBe(0);
  });
});
