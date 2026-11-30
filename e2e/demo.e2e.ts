import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// The full demo story, with typed capture standing in for the microphone and the
// ingestion API standing in for the rig and the device.

const RIG = { authorization: "Bearer e2e-ingest" };
const SENTENCE = "I replaced the front left motor because the bearings were damaged";

async function projectState(request: APIRequestContext) {
  return (await (await request.get("/api/state")).json()).state;
}

async function reset(request: APIRequestContext) {
  const res = await request.post("/api/reset", { headers: { "x-phylo-reset-key": "e2e-reset" } });
  expect(res.ok()).toBe(true);
}

async function describeChange(page: Page, text: string) {
  const box = page.getByLabel("Describe a hardware change");
  await box.fill(text);
  await box.press("Enter");
  return page.getByRole("region", { name: "Confirm change" });
}

async function demoStory(page: Page, request: APIRequestContext) {
  await expect(page.getByText("10/10 valid")).toBeVisible();
  await expect(page.getByTitle("Current engineering revision")).toHaveText("r0");

  // Priya's rig starts calibration on r0.
  const started = await request.post("/api/ingest/test-runs", {
    headers: RIG,
    data: { action: "start", test: "Drivetrain calibration", engineerId: "engineer-priya" },
  });
  expect(started.status()).toBe(201);
  const { run } = await started.json();
  expect(run).toMatchObject({ startedRevision: 0, source: "rig" });
  await expect(page.getByRole("button", { name: "Report Drivetrain calibration passed" })).toBeVisible();

  // Alex describes the swap. The draft fills itself in and previews the impact.
  let card = await describeChange(page, SENTENCE);
  await expect(card.getByLabel("Component")).toHaveValue("front-left-motor");
  await expect(card.getByLabel("Change type")).toHaveValue("replaced");
  await expect(card.getByLabel("Reason")).toHaveValue("The bearings were damaged");
  await expect(card.getByText("2 tests will go stale")).toBeVisible();
  await expect(card.getByText("Drivetrain calibration")).toBeVisible();
  await expect(card.getByText("Navigation localization")).toBeVisible();

  // Cancel has no side effects: no commit, no version change, nothing stale.
  const before = await projectState(request);
  await card.getByRole("button", { name: "Cancel" }).click();
  await expect(card).toBeHidden();
  const afterCancel = await projectState(request);
  expect(afterCancel.stateVersion).toBe(before.stateVersion);
  expect(afterCancel.commits).toHaveLength(0);
  expect(afterCancel.tests.filter((t: { status: string }) => t.status === "stale")).toHaveLength(0);

  // Confirm writes the commit and the engine invalidates the two dependent tests.
  card = await describeChange(page, SENTENCE);
  await expect(card.getByText("2 tests will go stale")).toBeVisible();
  await card.getByRole("button", { name: "Confirm" }).click();
  await expect(card).toBeHidden();
  await expect(page.getByText("8/10 valid")).toBeVisible();
  await expect(page.getByText("80%")).toBeVisible();
  await expect(page.getByTitle("Current engineering revision")).toHaveText("r1");
  await expect(page.getByLabel("Describe a hardware change")).toHaveValue("");

  const committed = await projectState(request);
  expect(committed.commits).toHaveLength(1);
  expect(committed.commits[0]).toMatchObject({ source: "typed", transcript: SENTENCE, reason: "The bearings were damaged", revision: 1, author: { id: "engineer-alex" } });
  expect(committed.tests.filter((t: { status: string }) => t.status === "stale").map((t: { id: string }) => t.id).sort()).toEqual([
    "drivetrain-calibration",
    "navigation-localization",
  ]);

  // The rig reports PASS for a run that started before the swap.
  const reported = await request.post("/api/ingest/test-runs", { headers: RIG, data: { action: "report", runId: run.id, result: "passed" } });
  expect(reported.ok()).toBe(true);
  expect((await reported.json()).run).toMatchObject({ status: "conflict", result: "passed", startedRevision: 0, completedRevision: 1 });
  await expect(page.getByText("Passed on r0 · hardware now r1").first()).toBeVisible();
  await expect(page.getByText("Retest required.")).toBeVisible();
  await expect(page.getByText("8/10 valid")).toBeVisible(); // the pass did not validate anything

  // A device reports new firmware. Phylo shows what was reported and waits for an engineer.
  const telemetry = await request.post("/api/ingest/telemetry", { headers: RIG, data: { deviceId: "motor-controller", firmwareVersion: "1.3" } });
  expect((await telemetry.json()).outcome).toBe("change-detected");
  const pending = page.getByRole("region", { name: "Confirm change" });
  await expect(pending.getByRole("heading")).toHaveText("Motor controller firmware 1.2 → 1.3 reported. Confirm?");
  await expect(pending.getByText("3 tests will go stale")).toBeVisible();
  await expect(page.getByText("8/10 valid")).toBeVisible(); // still nothing changed
  await pending.getByRole("button", { name: "Confirm" }).click();
  await expect(pending).toBeHidden();
  await expect(page.getByText("7/10 valid")).toBeVisible();

  const final = await projectState(request);
  expect(final.revision).toBe(2);
  expect(final.pendingDrafts).toEqual([]);
  expect(final.commits[1]).toMatchObject({ source: "firmware" });
  expect(final.components.find((c: { id: string }) => c.id === "motor-controller")).toMatchObject({ firmwareVersion: "1.3" });
}

test.beforeEach(async ({ request }) => {
  await reset(request);
});

test("the demo runs end to end, resets, and runs again", async ({ page, request }) => {
  await page.goto("/");
  await demoStory(page, request);

  // The open dashboard returns to the clean state without a reload.
  await reset(request);
  await demoStory(page, request);
});

test("an unclear description asks the engineer to choose, and commits nothing on its own", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByText("10/10 valid")).toBeVisible();
  const card = await describeChange(page, "replaced the motor");
  await expect(card.getByLabel("Component")).toHaveValue("");
  await expect(card.getByText("The description did not identify a component")).toBeVisible();
  await expect(card.getByRole("button", { name: "Confirm" })).toBeDisabled();

  await card.getByLabel("Component").selectOption("front-right-motor");
  await expect(card.getByText("2 tests will go stale")).toBeVisible();
  await expect(card.getByRole("button", { name: "Confirm" })).toBeEnabled();
  expect((await projectState(request)).commits).toHaveLength(0);
});
