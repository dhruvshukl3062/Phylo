import puppeteer from "puppeteer-core";
const out = process.argv[2];
const browser = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--no-sandbox","--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await page.goto("http://localhost:3200/", { waitUntil: "networkidle2", timeout: 60000 });
await page.waitForFunction(() => document.body.innerText.includes("Engine synced"), { timeout: 30000 }).catch(() => {});
await new Promise(r => setTimeout(r, 2500));
await page.screenshot({ path: `${out}/dashboard.png` });
// Commits view
const clicked = await page.evaluate(() => { const el=[...document.querySelectorAll("a,button")].find(e=>/^Commits/.test(e.textContent.trim())); if(el){el.click();return true;} return false; });
await new Promise(r => setTimeout(r, 1500));
await page.screenshot({ path: `${out}/commits.png` });
// Verification view
await page.evaluate(() => { const el=[...document.querySelectorAll("a,button")].find(e=>/^Verification/.test(e.textContent.trim())); if(el) el.click(); });
await new Promise(r => setTimeout(r, 1500));
await page.screenshot({ path: `${out}/verification.png` });
// 3D schematic if available
await page.evaluate(() => { const el=[...document.querySelectorAll("a,button")].find(e=>/^Overview/.test(e.textContent.trim())); if(el) el.click(); });
await new Promise(r => setTimeout(r, 1000));
await page.evaluate(() => { const el=[...document.querySelectorAll("button")].find(e=>/^Schematic$/.test(e.textContent.trim())); if(el) el.click(); });
await new Promise(r => setTimeout(r, 3500));
await page.screenshot({ path: `${out}/schematic.png` });
console.log("captured", clicked);
await browser.close();
