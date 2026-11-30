// The edit decision list. Shared by video.html (picture) and tools/events.mjs (sound),
// so a sound can never drift from the frame it belongs to.
//
// 120 BPM: one beat is 0.5 s = 15 frames. Every cut is on a beat.
export const FPS = 30;
export const DURATION = 20;
export const BEAT = 0.5;

export const CUTS = {
  hook: [0, 2],
  twin: [2, 5],
  voice: [5, 9],
  confirm: [9, 12],
  strip: [12, 13.5],
  graph: [13.5, 15],
  caught: [15, 18],
  outro: [18, 20],
};

export const SENTENCE = "I replaced the front left motor because the bearings were damaged";

/** Map footage (recorded by tools/capture.mjs) onto the cut list using its marks. */
export function buildTimeline(meta) {
  const mark = (clip, name) => {
    const v = meta.clips[clip].marks[name];
    if (v === undefined) throw new Error(`missing mark ${clip}.${name}`);
    return v;
  };
  const fr = (seconds) => Math.round(seconds * FPS);

  // Footage frame shown at the first frame of each cut, chosen so the key moment lands on a beat.
  const start = {
    // Pointer lands on the motor (label appears) at 3.5 s.
    twin: mark("twin", "hover") - fr(3.5 - CUTS.twin[0]),
    // The draft card rises exactly on the cut at 9.0 s; voice and confirm are one continuous take.
    voice: mark("flow", "card") - fr(CUTS.confirm[0] - CUTS.voice[0]),
    // 100% -> 80% lands on the beat at 12.5 s. ("committed" names the frame after the one the
    // new state first shows in, hence the -1.)
    strip: mark("flow", "committed") - 1 - fr(12.5 - CUTS.strip[0]),
    // The graph picks the commit up just after it lands, so the two tests turn stale on the beat at 14.0 s
    // (the app steps its propagation every 315 ms) and the result holds for the rest of the cut.
    graph: mark("flow", "committed") + 4,
    // The Verification page flips to "Conflict" on the beat at 15.5 s, leaving 2.5 s to read it.
    caught: mark("catch", "conflict") - fr(15.5 - CUTS.caught[0]),
  };
  start.confirm = start.voice + fr(CUTS.confirm[0] - CUTS.voice[0]);
  for (const [cut, f] of Object.entries(start)) if (f < 0) throw new Error(`${cut} needs ${-f} more frames of pre-roll`);

  const clipOf = { twin: "twin", voice: "flow", confirm: "flow", strip: "flow", graph: "flow", caught: "catch" };

  /** Video time of a footage frame within a cut. */
  const at = (cut, footageFrame) => CUTS[cut][0] + (footageFrame - start[cut]) / FPS;

  const words = SENTENCE.split(" ").map((word, i) => ({ word, t: at("voice", mark("flow", `word${i}`)) }));

  const events = {
    hookPass: 0,
    hookWrong: 0.5,
    twinHover: at("twin", mark("twin", "hover")),
    keydown: at("voice", mark("flow", "keydown")),
    words,
    keyup: at("voice", mark("flow", "keyup")),
    card: at("confirm", mark("flow", "card")),
    click: at("confirm", mark("flow", "click")),
    stale: at("strip", mark("flow", "committed") - 1),
    // The app's propagation advances one stage every 315 ms: the first test turns stale at stage 2, the second at stage 3.
    graphStale: [at("graph", mark("flow", "committed") + 19), at("graph", mark("flow", "committed") + 29)],
    rigPass: CUTS.caught[0],
    flagged: at("caught", mark("catch", "conflict")),
    outro: CUTS.outro[0],
  };

  /** Which footage frame the stage shows at video time t (null during hook and outro). */
  function footageAt(t) {
    for (const cut of ["twin", "voice", "confirm", "strip", "graph", "caught"]) {
      const [a, b] = CUTS[cut];
      if (t >= a - 1e-6 && t < b - 1e-6) {
        const clip = clipOf[cut];
        // The confirm cut holds on the click: the card closes one frame before the cut, and the
        // next cut replays the commit from the status bar, so the card must not blink away first.
        const last = cut === "confirm" ? mark("flow", "committed") - 2 : meta.clips[clip].frames - 1;
        const frame = Math.min(last, start[cut] + Math.round((t - a) * FPS));
        return { cut, clip, frame, mouse: meta.clips[clip].mouse[frame] };
      }
    }
    return null;
  }

  return { start, events, footageAt, at, mark, rects: meta.rects, clipOf };
}
