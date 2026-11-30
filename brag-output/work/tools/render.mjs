import puppeteer from "puppeteer-core";
import { pathToFileURL } from "node:url";
const [,, html, outDir, fpsArg="30", durArg="10", onlyArg] = process.argv;
const fps=+fpsArg, dur=+durArg, total=Math.round(fps*dur);
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--no-sandbox","--force-device-scale-factor=1","--hide-scrollbars","--font-render-hinting=none"] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(html).href, { waitUntil: "networkidle0" });
await page.evaluate(() => document.fonts.ready);
const frames = onlyArg ? onlyArg.split(",").map(Number) : [...Array(total).keys()];
for (const i of frames) {
  const t = i / fps;
  await page.evaluate((t) => window.seek(t), t);
  await page.screenshot({ path: `${outDir}/f${String(i).padStart(4,"0")}.png`, type: "png" });
}
console.log("rendered", frames.length, "frames");
await browser.close();
