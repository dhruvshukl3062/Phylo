// Restore the clean demo state: r0, 10/10 tests valid, no commits, runs or pending drafts.
//
//   npm run demo:reset
//
// Calls POST /api/reset on PHYLO_URL (default http://localhost:3000) with PHYLO_RESET_KEY.
// This resets the project the server is connected to. With the Supabase store that is the
// row every teammate shares.
const base = (process.env.PHYLO_URL ?? "http://localhost:3000").replace(/\/$/, "");
const key = process.env.PHYLO_RESET_KEY;

function fail(message: string): never {
  console.error(`demo:reset: ${message}`);
  process.exit(1);
}

if (!key) fail("PHYLO_RESET_KEY is not set. Add it to .env.local (the server needs the same value).");

let res: Response;
try {
  res = await fetch(`${base}/api/reset`, { method: "POST", headers: { "x-phylo-reset-key": key } });
} catch {
  fail(`could not reach ${base}. Is the dev server running? Set PHYLO_URL to point at it.`);
}
const data = await res.json().catch(() => null);
if (!res.ok) fail(`${res.status} ${data?.code ?? ""}: ${data?.error ?? res.statusText}`);

const { state } = data;
const valid = state.tests.filter((t: { status: string }) => t.status === "valid").length;
console.log(
  `reset ${base}: r${state.revision}, ${valid}/${state.tests.length} tests valid, ` +
    `${state.commits.length} commits, ${state.testRuns.length} runs, ${(state.pendingDrafts ?? []).length} pending drafts.`,
);
