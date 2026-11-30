// Renders video.html frame by frame. Every frame is a pure function of time (window.seek).
//
//   node render.mjs                      every frame     -> ../frames/%04d.png
//   node render.mjs --stills 1.5,3.6     check stills    -> ../stills/t-<time>.jpg
//   node render.mjs --footage footage-preview   use the low-res preview footage
import { chromium } from "playwright";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DURATION, FPS } from "../timeline.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2" };

// A static server for work/, bound to localhost: module scripts and fetch do not work from file://.
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message));
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
const footage = arg("--footage");
await page.goto(`http://127.0.0.1:${port}/video.html${footage ? `?footage=${footage}` : ""}`);
await page.evaluate(() => window.ready);
const frame = page.locator("#frame");

if (arg("--stills")) {
  const dir = path.join(root, "stills");
  fs.mkdirSync(dir, { recursive: true });
  for (const t of arg("--stills").split(",").map(Number)) {
    await page.evaluate((time) => window.seek(time), t);
    await frame.screenshot({ path: path.join(dir, `t-${t.toFixed(2).padStart(5, "0")}.jpg`), type: "jpeg", quality: 88 });
  }
  console.log(JSON.stringify(await page.evaluate(() => window.info())));
} else {
  const dir = path.join(root, "frames");
  const total = FPS * DURATION;
  // --range 355,410 re-renders just those frames in place (after a change that only touches them).
  const [from, to] = arg("--range") ? arg("--range").split(",").map(Number) : [0, total - 1];
  if (!arg("--range")) fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const started = Date.now();
  for (let i = from; i <= to; i++) {
    await page.evaluate((time) => window.seek(time), i / FPS);
    await frame.screenshot({ path: path.join(dir, `${String(i).padStart(4, "0")}.png`), type: "png" });
    if (i % 60 === 59) console.log(`${i + 1}/${total} frames, ${Math.round((Date.now() - started) / 1000)} s`);
  }
  console.log(`rendered ${total} frames to ${dir}`);
}
await browser.close();
server.close();
