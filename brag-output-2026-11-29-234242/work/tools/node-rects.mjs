// Measures where the graph's Impact-view nodes sit after the commit, in the same layout the
// footage was recorded in, and adds them to footage/meta.json as "flow.node.<id>".
import { chromium } from "playwright";
import fs from "node:fs";
import { BASE, HIDE_DEV, SENTENCE, reset } from "./lib.mjs";

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
await reset(page.request);
await page.goto(`${BASE}/`);
await page.addStyleTag({ content: HIDE_DEV });
await page.getByText("10/10 valid").waitFor();
await page.waitForTimeout(2500);
const box = page.getByLabel("Describe a hardware change");
await box.fill(SENTENCE);
await box.press("Enter");
const card = page.getByRole("region", { name: "Confirm change" });
await card.getByText("2 tests will go stale").waitFor();
await page.getByRole("group", { name: "Graph focus" }).getByRole("button", { name: "Impact" }).click();
await page.waitForTimeout(1200);
await card.getByRole("button", { name: "Confirm" }).click();
await page.getByText("8/10 valid").waitFor();
await page.waitForTimeout(2500);

const rects = await page.evaluate(() =>
  Object.fromEntries(
    [...document.querySelectorAll(".react-flow__node")].map((el) => {
      const r = el.getBoundingClientRect();
      return [`flow.node.${el.getAttribute("data-id")}`, [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100)];
    }),
  ),
);
console.log(rects);
const file = "../footage/meta.json";
const meta = JSON.parse(fs.readFileSync(file, "utf8"));
Object.assign(meta.rects, rects);
fs.writeFileSync(file, JSON.stringify(meta));
await browser.close();
