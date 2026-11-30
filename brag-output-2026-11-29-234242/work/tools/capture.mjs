// Records the footage for the 20 s cut from the real dashboard (memory store, never Supabase).
//
//   node capture.mjs            full quality: 1280x720 CSS at 3x  -> ../footage
//   PREVIEW=1 node capture.mjs  1x, every 3rd frame               -> ../footage-preview
//
// Clips:
//   twin   orbit the 3D twin, zoom, hover the front-left motor ("Front-left motor v1")
//   flow   hold ` and dictate -> draft card with impact preview -> Confirm -> 100% -> 80%, graph propagates
//   catch  a second run of the same story with the rig started first. Records two clips:
//          "running" (the test in progress on r0, before the swap) and "catch" (the rig reports
//          PASS and Phylo marks it "Passed on r0 · hardware now r1 · retest")
import { chromium } from "playwright";
import fs from "node:fs";
import { BASE, FAKE_SPEECH, HIDE_DEV, SENTENCE, reset, rigReport, rigStart } from "./lib.mjs";
import { PAGE_HOOKS, Recorder, easeOut } from "./recorder.mjs";

const PREVIEW = !!process.env.PREVIEW;
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null; // e.g. ONLY=twin
const dir = PREVIEW ? "../footage-preview" : "../footage";
const want = (clip) => !ONLY || ONLY.includes(clip);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: PREVIEW ? 1 : 3 });
await ctx.addInitScript(FAKE_SPEECH);
await ctx.addInitScript(PAGE_HOOKS);
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.clock.install();
await reset(page.request);
await page.goto(`${BASE}/`);
await page.addStyleTag({ content: HIDE_DEV });
await page.getByText("10/10 valid").waitFor();
await page.waitForTimeout(4000); // real time: fonts, 3D assembly, first layout

const rec = new Recorder(page, { dir, stride: PREVIEW ? 3 : 1, quality: PREVIEW ? 80 : 90 });
if (ONLY && fs.existsSync(`${dir}/meta.json`)) {
  const previous = JSON.parse(fs.readFileSync(`${dir}/meta.json`, "utf8"));
  Object.assign(rec.meta.clips, previous.clips);
  Object.assign(rec.meta.rects, previous.rects);
  Object.assign(rec.meta.notes, previous.notes);
}
await rec.pause();
const text = (t) => page.getByText(t, { exact: false }).first();
const until = async (locator, limit = 150) => {
  for (let i = 0; i < limit; i++) {
    if (await locator.isVisible()) return i;
    await rec.tick();
  }
  throw new Error(`timed out waiting for ${locator}`);
};
const labelText = () => page.evaluate(() => document.querySelector('[class*="sceneLabel"]')?.textContent ?? "");

// ───────────────────────────── twin ─────────────────────────────
if (want("twin")) {
  await page.getByRole("button", { name: "Expand digital twin" }).click();
  await rec.hold(24);
  const canvas = await rec.rect("twin.canvas", page.locator("canvas").first());
  const start = { x: canvas.x + canvas.width * 0.7, y: canvas.y + canvas.height * 0.86 };
  await rec.setMouse(start.x - 60, start.y + 30);
  await rec.hold(4);

  rec.begin("twin");
  await rec.glide(start.x, start.y, 8);
  rec.mark("dragStart");
  await rec.down();
  await rec.glide(start.x + 168, start.y + 4, 34, { bow: 10 });
  await rec.up();
  rec.mark("dragEnd");
  await rec.hold(1);
  // Scroll to zoom, the way a person would: two notches.
  rec.mark("zoomStart");
  for (const notch of [-22, -20]) {
    await page.mouse.wheel(0, notch);
    await rec.hold(3);
  }
  await rec.hold(10);
  rec.mark("zoomEnd");
  const rest = { ...rec.mouse };

  // Off the record: find where the front-left motor sits on screen in this pose.
  const clip = rec.end();
  const hits = [];
  for (let y = canvas.y + 24; y < canvas.y + canvas.height - 16; y += 12) {
    for (let x = canvas.x + 200; x < canvas.x + canvas.width - 200; x += 12) {
      await page.mouse.move(x, y);
      await rec.tick();
      if ((await labelText()).startsWith("Front-left motor")) hits.push([x, y]);
    }
  }
  if (!hits.length) throw new Error("front-left motor is not visible in this pose");
  const target = { x: hits.reduce((s, p) => s + p[0], 0) / hits.length, y: hits.reduce((s, p) => s + p[1], 0) / hits.length };
  // Snap to the hit nearest the centroid (the centroid of a hollow shape can miss it).
  hits.sort((a, b) => Math.hypot(a[0] - target.x, a[1] - target.y) - Math.hypot(b[0] - target.x, b[1] - target.y));
  [target.x, target.y] = hits[0];
  rec.meta.notes.motorHits = hits.length;
  await rec.setMouse(rest.x, rest.y);
  await rec.hold(4);
  if (await labelText()) console.log("warning: resting pointer still hovers", await labelText());

  rec.clip = clip; // resume the same clip; nothing on screen moved in between
  await rec.glide(target.x, target.y, 12, { bow: -14 });
  rec.mark("hover");
  await rec.hold(4);
  if (!(await labelText()).startsWith("Front-left motor")) throw new Error(`hover shows "${await labelText()}"`);
  await rec.rect("twin.label", page.locator('[class*="sceneLabel"]'));
  rec.meta.rects["twin.motor"] = [target.x, target.y, 0, 0];
  await rec.hold(56);
  rec.end();
  console.log("twin", clip.frames, clip.marks, "label", await labelText(), rec.meta.rects["twin.label"]);

  // Back to the workspace layout for the rest.
  await rec.setMouse(884, 548);
  await page.getByRole("button", { name: "Restore workspace layout" }).evaluate((el) => el.click());
  await rec.hold(40);
  rec.save();
}

// ───────────────────────────── flow ─────────────────────────────
if (want("flow")) {
  await rec.setMouse(884, 548);
  await rec.hold(10);
  await rec.rect("flow.bar", page.locator("[data-capture-phase]"));
  await rec.rect("flow.input", page.getByLabel("Describe a hardware change"));
  await rec.rect("flow.mic", page.getByRole("button", { name: "Hold to talk" }));
  await rec.rect("flow.strip.validity", text("10/10 valid").locator("xpath=ancestor::*[self::button or self::div][1]"));
  await rec.rect("flow.revision", page.getByTitle("Current engineering revision"));

  rec.begin("flow");
  await rec.hold(14);
  rec.mark("keydown");
  await page.keyboard.down("`");
  await rec.hold(9);
  const words = SENTENCE.split(" ");
  //             I  replaced the front left motor because the bearings were damaged
  const beats = [5, 11, 5, 8, 8, 13, 11, 5, 11, 6, 12];
  for (let i = 0; i < words.length; i++) {
    rec.mark(`word${i}`);
    await page.evaluate((t) => window.__speech.say(t), words.slice(0, i + 1).join(" "));
    await rec.hold(beats[i]);
  }
  await rec.hold(5);
  rec.mark("keyup");
  await page.keyboard.up("`");
  const card = page.getByRole("region", { name: "Confirm change" });
  await until(card);
  rec.mark("card");
  await until(card.getByText("2 tests will go stale"));
  rec.mark("impact");
  await rec.hold(12);
  await rec.rect("flow.card", card);
  await rec.rect("flow.card.impact", card.getByText("2 tests will go stale").locator("xpath=ancestor::div[@aria-live][1]"));
  const confirm = await rec.rect("flow.card.confirm", card.getByRole("button", { name: "Confirm" }));
  // Show the same impact in the graph's Impact view (set without moving the pointer).
  await page.getByRole("group", { name: "Graph focus" }).getByRole("button", { name: "Impact" }).evaluate((el) => el.click());
  rec.mark("impactView");
  await rec.hold(48);
  await rec.glide(confirm.x + confirm.width * 0.55, confirm.y + confirm.height * 0.55, 18, { bow: 16 });
  await rec.hold(8);
  await rec.rect("flow.graph.draft", page.locator(".react-flow__nodes"));
  await rec.syncWallClock();
  rec.mark("click");
  await rec.down();
  await rec.hold(3);
  await rec.up();
  const lag = await until(text("8/10 valid"));
  rec.mark("committed");
  rec.meta.notes.commitLagFrames = lag;
  await rec.hold(20);
  await rec.rect("flow.strip.validity.after", text("8/10 valid").locator("xpath=ancestor::*[self::button or self::div][1]"));
  await rec.rect("flow.strip.stale.after", page.getByRole("button", { name: /Stale/ }).first());
  await rec.rect("flow.graph.nodes", page.locator(".react-flow__nodes"));
  const banner = page.getByText("2 tests invalidated").locator("xpath=ancestor::div[contains(@class,'pointer-events-auto')][1]");
  if (await banner.count()) await rec.rect("flow.banner", banner);
  await rec.hold(110);
  const flow = rec.end();
  console.log("flow", flow.frames, flow.marks, "commit lag", lag);
  rec.save();
}

// ───────────────────────────── catch ─────────────────────────────
if (want("catch")) {
  // Same story again, this time with Priya's rig started before the swap.
  await reset(page.request);
  await rec.setMouse(884, 548);
  await until(text("10/10 valid"), 200);
  await rec.hold(20);
  await rec.syncWallClock();
  const run = await rigStart(page.request);
  await until(text("9/10 valid"), 200);

  // "A test is running": the Verification page with the rig's run in progress on r0, before the swap.
  await page.getByRole("button", { name: "Verification" }).first().evaluate((el) => el.click());
  await rec.hold(30);
  await rec.setMouse(1150, 640);
  await rec.hold(6);
  rec.begin("running");
  await rec.hold(20);
  await rec.rect("running.started", page.getByText(/^Started /).first());
  await rec.hold(60);
  const running = rec.end();
  console.log("running", running.frames, rec.meta.rects["running.started"]);

  const box = page.getByLabel("Describe a hardware change");
  await box.fill(SENTENCE);
  await box.press("Enter");
  const card = page.getByRole("region", { name: "Confirm change" });
  await until(card.getByText("2 tests will go stale"));
  await rec.syncWallClock();
  await card.getByRole("button", { name: "Confirm" }).evaluate((el) => el.click());
  await until(text("8/10 valid"));
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await rec.hold(60);
  const row = page.getByText("Drivetrain calibration", { exact: true }).first().locator("xpath=ancestor::*[self::tr or @role='row' or self::li][1]");
  if (await row.count()) await rec.rect("catch.row.before", row);

  rec.begin("catch");
  await rec.hold(36);
  await rec.syncWallClock();
  rec.mark("report");
  const reported = await rigReport(page.request, run.id);
  rec.meta.notes.reportedRun = { status: reported.run.status, result: reported.run.result, startedRevision: reported.run.startedRevision, completedRevision: reported.run.completedRevision };
  await until(text("Passed on r0 · hardware now r1"), 200);
  rec.mark("conflict");
  await rec.hold(10);
  const headline = text("Passed on r0 · hardware now r1");
  await rec.rect("catch.headline", headline);
  await rec.rect("catch.alert", headline.locator("xpath=ancestor::*[contains(@class,'border')][1]"));
  const retest = page.getByText("Passed on r0 · hardware now r1 · retest").first();
  await rec.rect("catch.retest", retest);
  await rec.rect("catch.status", page.getByText("Conflict", { exact: true }).last());
  await rec.hold(190); // the re-cut holds on this row for 5.5 s
  const c = rec.end();
  console.log("catch", c.frames, c.marks, rec.meta.notes.reportedRun);
  rec.save();
}

rec.save();
await browser.close();
console.log("rects", JSON.stringify(rec.meta.rects, null, 1));
