// Runs the project's real rig simulator through the demo story and saves its stdout,
// so the terminal in cut 7 shows what the script actually printed.
//
//   reset -> `npm run rig:calibrate -- --wait 20` -> (2 s in) Alex's motor swap is committed -> rig reports PASS
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.PHYLO_URL ?? "http://localhost:3230";
const WAIT = process.env.RIG_WAIT ?? "20";
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");

const reset = await fetch(`${BASE}/api/reset`, { method: "POST", headers: { "x-phylo-reset-key": "brag-reset" } });
if (!reset.ok) throw new Error(`reset failed ${reset.status}`);

const child = spawn("npx", ["tsx", "scripts/rig-sim.mts", "calibrate", "--wait", WAIT, "--url", BASE], {
  cwd: repo,
  env: { ...process.env, PHYLO_INGEST_TOKEN: "brag-ingest" },
});
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => process.stderr.write(d));

// Wait until the rig has started its run, then commit the swap the way the confirm card does.
for (;;) {
  await new Promise((r) => setTimeout(r, 250));
  if (out.includes("running for")) break;
}
await new Promise((r) => setTimeout(r, 2000));
const { state } = await (await fetch(`${BASE}/api/state`)).json();
const commit = await fetch(`${BASE}/api/commits`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    engineerId: "engineer-alex",
    message: "Replaced front-left motor",
    reason: "The bearings were damaged",
    source: "voice",
    transcript: "I replaced the front left motor because the bearings were damaged",
    changes: [{ componentId: "front-left-motor", action: "replaced", description: "The bearings were damaged" }],
    expectedStateVersion: state.stateVersion,
  }),
});
if (!commit.ok) throw new Error(`commit failed ${commit.status} ${await commit.text()}`);

const code = await new Promise((resolve) => child.on("close", resolve));
if (code !== 0) throw new Error(`rig-sim exited ${code}`);
const lines = out.trimEnd().split("\n");
const result = { command: `npm run rig:calibrate -- --wait ${WAIT}`, lines };
fs.writeFileSync(path.join(here, "../rig-output.json"), JSON.stringify(result, null, 2));
console.log(result);
