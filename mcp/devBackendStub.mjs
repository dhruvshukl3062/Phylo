/**
 * LOCAL TEST HARNESS — NOT the Phylo backend.
 *
 * A throwaway in-memory stand-in for Developer 4's src/app/api/* routes, so the
 * VoiceOS/MCP integration can be exercised end to end before those routes land.
 * It implements docs/API.md and the docs/ENGINE.md state-transition rules closely
 * enough to test tool behaviour, including version conflicts and mid-run hardware
 * changes. Never run it in the demo: use the real Next.js app.
 *
 *   node mcp/devBackendStub.mjs        # http://localhost:4311
 */
import { createServer } from "node:http";

const state = {
  revision: 0,
  stateVersion: 1,
  components: [
    { id: "cmp_battery", name: "Main Battery Pack", category: "power", version: 1, description: "48V LiFePO4 pack" },
    { id: "cmp_motor_fl", name: "Front-Left Drive Motor", category: "drivetrain", version: 1, description: "Brushless hub motor" },
    { id: "cmp_motor_fr", name: "Front-Right Drive Motor", category: "drivetrain", version: 1, description: "Brushless hub motor" },
    { id: "cmp_gearbox", name: "Drivetrain Gearbox", category: "drivetrain", version: 1, description: "20:1 planetary" },
    { id: "cmp_arm", name: "Manipulator Arm", category: "manipulation", version: 1, description: "6-DOF arm" },
  ],
  dependencies: [
    { source: "cmp_battery", target: "cmp_motor_fl" },
    { source: "cmp_battery", target: "cmp_motor_fr" },
    { source: "cmp_motor_fl", target: "test_drivetrain_cal" },
    { source: "cmp_motor_fr", target: "test_drivetrain_cal" },
    { source: "cmp_gearbox", target: "test_drivetrain_cal" },
    { source: "cmp_battery", target: "test_endurance" },
    { source: "cmp_arm", target: "test_arm_repeat" },
  ],
  tests: [
    { id: "test_drivetrain_cal", name: "Drivetrain Calibration", description: "Wheel odometry and torque calibration", status: "valid", durationMinutes: 30, verifiedVersions: { cmp_motor_fl: 1, cmp_motor_fr: 1, cmp_gearbox: 1 } },
    { id: "test_endurance", name: "Endurance Run", description: "90 minute continuous drive", status: "valid", durationMinutes: 45, verifiedVersions: { cmp_battery: 1 } },
    { id: "test_arm_repeat", name: "Arm Repeatability", description: "Pose repeatability within 0.5mm", status: "valid", durationMinutes: 20, verifiedVersions: { cmp_arm: 1 } },
  ],
  testRuns: [],
  commits: [],
  engineers: [
    { id: "eng_a", name: "Engineer A", role: "mechanical" },
    { id: "eng_b", name: "Engineer B", role: "electrical" },
  ],
};

let forceConflictOnce = false;
let writeAttempts = 0;

const testIds = new Set(state.tests.map((t) => t.id));

function downstream(ids) {
  const seen = new Set(ids);
  const queue = [...ids];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const edge of state.dependencies) {
      if (edge.source === current && !seen.has(edge.target)) {
        seen.add(edge.target);
        queue.push(edge.target);
      }
    }
  }
  const all = [...seen];
  return {
    affectedComponentIds: all.filter((id) => !testIds.has(id)),
    affectedTestIds: all.filter((id) => testIds.has(id)),
  };
}

function upstreamComponents(testId) {
  const seen = new Set([testId]);
  const queue = [testId];
  while (queue.length > 0) {
    const current = queue.shift();
    for (const edge of state.dependencies) {
      if (edge.target === current && !seen.has(edge.source)) {
        seen.add(edge.source);
        queue.push(edge.source);
      }
    }
  }
  const versions = {};
  for (const id of seen) {
    const component = state.components.find((c) => c.id === id);
    if (component) versions[component.id] = component.version;
  }
  return versions;
}

function paths(fromIds, targetIds) {
  const found = [];
  for (const start of fromIds) {
    for (const target of targetIds) {
      const queue = [[start]];
      const visited = new Set([start]);
      while (queue.length > 0) {
        const path = queue.shift();
        const tail = path[path.length - 1];
        if (tail === target) { found.push(path); break; }
        for (const edge of state.dependencies) {
          if (edge.source === tail && !visited.has(edge.target)) {
            visited.add(edge.target);
            queue.push([...path, edge.target]);
          }
        }
      }
    }
  }
  return found;
}

function retestMinutes(testIdList) {
  return testIdList.reduce((total, id) => total + (state.tests.find((t) => t.id === id)?.durationMinutes ?? 0), 0);
}

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function versionGate(res, expected) {
  if (forceConflictOnce) {
    forceConflictOnce = false;
    send(res, 409, { error: "Project state changed.", code: "STATE_VERSION_CONFLICT" });
    return false;
  }
  if (expected !== state.stateVersion) {
    send(res, 409, { error: `Expected state version ${expected}, current is ${state.stateVersion}.`, code: "STATE_VERSION_CONFLICT" });
    return false;
  }
  return true;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  let body = {};
  if (req.method === "POST") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    if (raw) { try { body = JSON.parse(raw); } catch { return send(res, 400, { error: "bad json", code: "BAD_JSON" }); } }
  }

  if (url.pathname === "/__force_conflict") { forceConflictOnce = true; return send(res, 200, { ok: true }); }
  if (url.pathname === "/__write_attempts") return send(res, 200, { writeAttempts });
  if (url.pathname === "/api/state" && req.method === "GET") return send(res, 200, { state });

  if (url.pathname === "/api/simulate" && req.method === "POST") {
    const ids = (body.changes ?? []).map((c) => c.componentId);
    const affected = downstream(ids);
    return send(res, 200, {
      simulation: {
        ...affected,
        estimatedRetestMinutes: retestMinutes(affected.affectedTestIds),
        dependencyPaths: paths(ids, affected.affectedTestIds),
      },
    });
  }

  if (url.pathname === "/api/commits" && req.method === "POST") {
    writeAttempts += 1;
    if (!versionGate(res, body.expectedStateVersion)) return;
    const author = state.engineers.find((e) => e.id === body.engineerId);
    if (!author) return send(res, 400, { error: `Unknown engineer ${body.engineerId}`, code: "UNKNOWN_ENGINEER" });

    const ids = body.changes.map((c) => c.componentId);
    const beforeVersions = {};
    const afterVersions = {};
    for (const id of ids) {
      const component = state.components.find((c) => c.id === id);
      if (!component) return send(res, 400, { error: `Unknown component ${id}`, code: "UNKNOWN_COMPONENT" });
      beforeVersions[id] = component.version;
      component.version += 1;
      afterVersions[id] = component.version;
    }
    const affected = downstream(ids);
    for (const testId of affected.affectedTestIds) {
      const test = state.tests.find((t) => t.id === testId);
      if (test) test.status = "stale";
    }
    state.revision += 1;
    state.stateVersion += 1;
    const commit = {
      id: `commit_${state.revision}`,
      revision: state.revision,
      author,
      message: body.message,
      ...(body.reason === undefined ? {} : { reason: body.reason }),
      timestamp: new Date().toISOString(),
      changes: body.changes,
      ...affected,
      beforeVersions,
      afterVersions,
    };
    state.commits.push(commit);
    return send(res, 200, { state, commit });
  }

  if (url.pathname === "/api/tests" && req.method === "POST") {
    writeAttempts += 1;
    if (!versionGate(res, body.expectedStateVersion)) return;

    if (body.action === "start") {
      const test = state.tests.find((t) => t.id === body.testId);
      if (!test) return send(res, 400, { error: `Unknown test ${body.testId}`, code: "UNKNOWN_TEST" });
      const run = {
        id: `run_${state.testRuns.length + 1}`,
        testId: test.id,
        engineerId: body.engineerId,
        startedAt: new Date().toISOString(),
        componentVersions: upstreamComponents(test.id),
        status: "running",
      };
      state.testRuns.push(run);
      state.stateVersion += 1;
      return send(res, 200, { state, run });
    }

    if (body.action === "complete") {
      const run = state.testRuns.find((r) => r.id === body.runId);
      if (!run) return send(res, 400, { error: `Unknown run ${body.runId}`, code: "UNKNOWN_RUN" });
      const current = upstreamComponents(run.testId);
      const changed = Object.keys(run.componentVersions).filter((id) => current[id] !== run.componentVersions[id]);
      run.completedAt = new Date().toISOString();
      const test = state.tests.find((t) => t.id === run.testId);
      if (changed.length > 0) {
        run.status = "conflict";
        run.conflictingComponentIds = changed;
        if (test) test.status = "stale";
      } else {
        run.status = body.result;
        if (test) {
          test.status = body.result === "passed" ? "valid" : "failed";
          if (body.result === "passed") test.verifiedVersions = current;
        }
      }
      state.stateVersion += 1;
      return send(res, 200, { state, run });
    }
    return send(res, 400, { error: "Unknown test action", code: "BAD_ACTION" });
  }

  return send(res, 404, { error: "Not found", code: "NOT_FOUND" });
});

server.listen(4311, () => console.log("phylo stub on http://localhost:4311"));
