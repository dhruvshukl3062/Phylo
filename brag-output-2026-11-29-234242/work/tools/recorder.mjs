// Deterministic recorder for the live dashboard.
//
// The page runs on Playwright's fake clock. Each recorded frame advances that clock by exactly
// 1/30 s, lets pending API calls and React commits land, steps CSS animations by the same amount,
// and takes a screenshot. Footage is therefore a true 30 fps regardless of how long a frame takes
// to render (the 3D view is software-rendered in headless Chrome).
import fs from "node:fs";
import path from "node:path";

export const FPS = 30;

/** Runs in the page before any app code. */
export const PAGE_HOOKS = `
(() => {
  // Count in-flight API calls so the recorder can wait for them between frames.
  const realFetch = window.fetch;
  window.__pending = 0;
  window.fetch = function (...args) {
    const url = String(args[0] && args[0].url ? args[0].url : args[0]);
    if (!url.includes("/api/")) return realFetch.apply(this, args);
    window.__pending++;
    const done = () => { window.__pending--; };
    const p = realFetch.apply(this, args);
    p.then((res) => res.clone().arrayBuffer().then(done, done), done);
    return p;
  };

  // A real (unfaked) macrotask hop: lets React's scheduler commit.
  window.__hop = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => resolve(); c.port2.postMessage(0); });

  // CSS transitions and animations ignore the fake clock, so step them by hand.
  const seen = new WeakMap();
  window.__stepAnims = (dt) => {
    for (const a of document.getAnimations()) {
      let t = seen.get(a);
      if (t === undefined) { t = 0; try { a.pause(); } catch {} }
      t += dt;
      seen.set(a, t);
      try {
        const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
        if (Number.isFinite(end) && t >= end) a.finish(); else a.currentTime = t;
      } catch {}
    }
  };
})();
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Recorder {
  /**
   * @param {import("playwright").Page} page
   * @param {{ dir: string, stride?: number, quality?: number }} options stride > 1 keeps every nth frame (previews).
   */
  constructor(page, { dir, stride = 1, quality = 90 }) {
    this.page = page;
    this.dir = dir;
    this.stride = stride;
    this.quality = quality;
    this.ticks = 0;
    this.mouse = { x: 640, y: 360, down: false };
    this.clip = null;
    this.meta = { fps: FPS, stride, clips: {}, rects: {}, notes: {} };
  }

  /** Freeze the page clock. Call once the app has loaded. */
  async pause() {
    const now = await this.page.evaluate(() => Date.now());
    await this.page.clock.pauseAt(now + 3000);
    await this.settle();
  }

  /** Align the page's wall clock with real time so "x ago" labels agree with server timestamps. */
  async syncWallClock() {
    await this.page.clock.setSystemTime(Date.now());
  }

  async settle() {
    for (let round = 0; round < 6; round++) {
      await this.page.evaluate(() => window.__hop());
      const started = Date.now();
      while ((await this.page.evaluate(() => window.__pending)) > 0) {
        if (Date.now() - started > 8000) throw new Error("API call did not settle");
        await sleep(4);
      }
      await this.page.evaluate(() => window.__hop().then(() => window.__hop()));
      if ((await this.page.evaluate(() => window.__pending)) === 0) return;
    }
  }

  begin(name) {
    this.clip = { name, frames: 0, kept: 0, marks: {}, mouse: [] };
    this.meta.clips[name] = this.clip;
    fs.mkdirSync(path.join(this.dir, name), { recursive: true });
  }

  end() {
    const clip = this.clip;
    this.clip = null;
    return clip;
  }

  /** Name the next frame to be recorded. */
  mark(name) {
    if (this.clip) this.clip.marks[name] = this.clip.frames;
  }

  /** Advance one frame of page time; record it when a clip is open. */
  async tick() {
    const dt = this.ticks % 3 === 2 ? 34 : 33; // 100 ms every three frames
    this.ticks++;
    await this.page.clock.runFor(dt);
    await this.settle();
    await this.page.evaluate((ms) => window.__stepAnims(ms), dt);
    if (!this.clip) return;
    const index = this.clip.frames++;
    this.clip.mouse.push([Math.round(this.mouse.x * 10) / 10, Math.round(this.mouse.y * 10) / 10, this.mouse.down ? 1 : 0]);
    if (index % this.stride === 0) {
      this.clip.kept++;
      await this.page.screenshot({ path: path.join(this.dir, this.clip.name, `${String(index).padStart(4, "0")}.jpg`), type: "jpeg", quality: this.quality });
    }
  }

  async hold(frames) {
    for (let i = 0; i < frames; i++) await this.tick();
  }

  async setMouse(x, y) {
    this.mouse.x = x;
    this.mouse.y = y;
    await this.page.mouse.move(x, y);
  }

  /** Glide the pointer along a slightly curved path, one step per frame. */
  async glide(x, y, frames, { bow = 0, ease = easeInOut } = {}) {
    const from = { ...this.mouse };
    const dx = x - from.x;
    const dy = y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    for (let i = 1; i <= frames; i++) {
      const p = ease(i / frames);
      const arc = Math.sin(p * Math.PI) * bow;
      await this.setMouse(from.x + dx * p + (-dy / len) * arc, from.y + dy * p + (dx / len) * arc);
      await this.tick();
    }
  }

  async down() {
    this.mouse.down = true;
    await this.page.mouse.down();
  }

  async up() {
    this.mouse.down = false;
    await this.page.mouse.up();
  }

  /** Record an element's box (CSS px) for the edit to frame against. */
  async rect(name, locator) {
    const box = await locator.boundingBox();
    if (!box) throw new Error(`no box for ${name}`);
    this.meta.rects[name] = [box.x, box.y, box.width, box.height].map((v) => Math.round(v * 100) / 100);
    return box;
  }

  save() {
    fs.writeFileSync(path.join(this.dir, "meta.json"), JSON.stringify(this.meta));
  }
}

export function easeInOut(p) {
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

export function easeOut(p) {
  return 1 - Math.pow(1 - p, 3);
}
