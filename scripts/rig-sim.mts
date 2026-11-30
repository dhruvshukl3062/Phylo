// Stands in for a test rig and for a device reporting telemetry, using the same HTTP API they would.
//
//   npm run rig:calibrate -- --wait 20            start "Drivetrain calibration" as Priya, wait, report PASS
//   npm run rig:telemetry -- --device motor-controller --fw 1.3
//
// Reads PHYLO_URL (default http://localhost:3000) and PHYLO_INGEST_TOKEN from the environment or .env.local.
import { parseArgs } from "node:util";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: "string" },
    wait: { type: "string", default: "20" },
    test: { type: "string", default: "Drivetrain calibration" },
    engineer: { type: "string", default: "engineer-priya" },
    result: { type: "string", default: "passed" },
    device: { type: "string" },
    fw: { type: "string" },
    serial: { type: "string" },
  },
});

const base = (values.url ?? process.env.PHYLO_URL ?? "http://localhost:3000").replace(/\/$/, "");
const token = process.env.PHYLO_INGEST_TOKEN;

function fail(message: string): never {
  console.error(`rig-sim: ${message}`);
  process.exit(1);
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch {
    fail(`could not reach ${base}. Is the dev server running? Set PHYLO_URL or pass --url.`);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) fail(`${path} returned ${res.status} ${data?.code ?? ""}: ${data?.error ?? res.statusText}`);
  return data as T;
}

if (!token) fail("PHYLO_INGEST_TOKEN is not set. Add it to .env.local (the server needs the same value).");

const command = positionals[0];

if (command === "calibrate") {
  const seconds = Number(values.wait);
  if (!Number.isFinite(seconds) || seconds < 0) fail("--wait must be a number of seconds.");
  if (values.result !== "passed" && values.result !== "failed") fail("--result must be passed or failed.");

  const started = await post<{ run: { id: string; startedRevision?: number } }>("/api/ingest/test-runs", {
    action: "start", test: values.test, engineerId: values.engineer,
  });
  console.log(`started "${values.test}" as ${values.engineer} on r${started.run.startedRevision ?? "?"} (run ${started.run.id})`);
  console.log(`running for ${seconds}s…`);
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));

  const reported = await post<{ run: { status: string; conflictingComponentIds?: string[] }; state: { revision: number } }>("/api/ingest/test-runs", {
    action: "report", runId: started.run.id, result: values.result,
  });
  if (reported.run.status === "conflict") {
    console.log(
      `reported ${values.result.toUpperCase()}, but ${reported.run.conflictingComponentIds?.join(", ")} changed during the run: ` +
        `${values.result} on r${started.run.startedRevision ?? "?"}, hardware now r${reported.state.revision}. Retest required.`,
    );
  } else {
    console.log(`reported ${values.result.toUpperCase()}: test is ${reported.run.status} on r${reported.state.revision}.`);
  }
} else if (command === "telemetry") {
  if (!values.device) fail("--device is required (a component id or alias, e.g. motor-controller).");
  if (!values.fw && !values.serial) fail("pass --fw <version> and/or --serial <serial>.");
  const res = await post<{ outcome: string; draft: { message: string; reason?: string } | null }>("/api/ingest/telemetry", {
    deviceId: values.device, ...(values.fw ? { firmwareVersion: values.fw } : {}), ...(values.serial ? { serial: values.serial } : {}),
  });
  console.log(res.draft ? `${res.outcome}: "${res.draft.message}" is waiting for an engineer to confirm (${res.draft.reason}).` : `${res.outcome}: nothing to confirm.`);
} else {
  fail("usage: rig-sim <calibrate|telemetry> [options]. See the header of scripts/rig-sim.mts.");
}
