// Route tests against the in-memory store with the real engine.
import { beforeEach, describe, expect, it } from "vitest";
import type { ProjectState } from "../src/types";
import { resetMemoryStore } from "../src/lib/store";
import * as stateRoute from "../src/app/api/state/route";
import * as commits from "../src/app/api/commits/route";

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
