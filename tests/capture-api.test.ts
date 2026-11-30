// Route tests against the in-memory store with the real engine.
import { beforeEach, describe, expect, it } from "vitest";
import type { ProjectState } from "../src/types";
import { resetMemoryStore } from "../src/lib/store";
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

  it.each(["voice", "typed", "rig", "firmware", "manual"])("accepts %s", async (source) => {
    const res = await commit(source);
    expect(res.status).toBe(201);
    expect((await res.json()).commit.source).toBe(source);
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
