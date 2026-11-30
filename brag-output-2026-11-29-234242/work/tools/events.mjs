// Writes ../events.json: the video times the soundtrack has to hit, derived from the same
// timeline module the picture uses.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BEAT, COVER_AT, CUTS, DURATION, FPS, buildTimeline } from "../timeline.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const meta = JSON.parse(fs.readFileSync(path.join(here, "../footage/meta.json"), "utf8"));
const { events, start } = buildTimeline(meta);
const out = { fps: FPS, duration: DURATION, frames: Math.round(FPS * DURATION), coverFrame: Math.round(FPS * COVER_AT), beat: BEAT, cuts: CUTS, start, events };
fs.writeFileSync(path.join(here, "../events.json"), JSON.stringify(out, null, 2));

// Every cut must sit on the beat grid.
for (const [name, [a]] of Object.entries(CUTS)) {
  if (Math.abs(a / BEAT - Math.round(a / BEAT)) > 1e-9) throw new Error(`cut ${name} at ${a}s is off the beat`);
}
console.log(JSON.stringify(out.events));
