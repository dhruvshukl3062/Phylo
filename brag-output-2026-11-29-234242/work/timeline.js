// The edit decision list. Shared by video.html (picture) and tools/events.mjs (sound),
// so a sound can never drift from the frame it belongs to.
//
// This is the re-cut that follows judge_out/REPORT.md: the test is shown running before the
// swap, the payoff holds for 5.5 s, and the logo is short.
//
// 120 BPM: one beat is 0.5 s = 15 frames. Every cut is on a beat.
export const FPS = 30;
export const DURATION = 20;
export const BEAT = 0.5;

export const CUTS = {
  hook: [0, 1.5], //      "Test passed." / "On hardware that changed."
  running: [1.5, 3], //   the rig's test in progress, in the terminal and in Phylo
  twin: [3, 4], //        pointer on the motor: "Front-left motor v1"
  voice: [4, 7.5], //     the spoken change, word by word
  confirm: [7.5, 9], //   draft card at the punch-in: "2 tests will go stale", Confirm
  strip: [9, 10.5], //    100% -> 80%, 2 Stale
  graph: [10.5, 12.5], // the two downstream tests turn stale
  caught: [12.5, 18.5], // rig reports PASSED, then Phylo's Conflict row; logo lockup from 16.5
  outro: [18.5, 20], //   logo
};

/** When the logo lockup joins the payoff shot. */
export const LOCKUP_AT = 16.5;
/** The frame to use as the cover: the payoff with the lockup in. */
export const COVER_AT = 17.5;

export const SENTENCE = "I replaced the front left motor because the bearings were damaged";

/** Map footage (recorded by tools/capture.mjs) onto the cut list using its marks. */
export function buildTimeline(meta) {
  const mark = (clip, name) => {
    const v = meta.clips[clip].marks[name];
    if (v === undefined) throw new Error(`missing mark ${clip}.${name}`);
    return v;
  };
  const fr = (seconds) => Math.round(seconds * FPS);
  // "committed" names the frame after the one the new state first shows in.
  const landed = mark("flow", "committed") - 1;

  // Footage frame shown at the first frame of each cut, chosen so the key moment lands on a beat.
  const start = {
    running: 4,
    // The pointer is just arriving on the motor; the label pops within the first few frames.
    twin: mark("twin", "hover") - 5,
    // The key is already held; the first word arrives 0.2 s in.
    voice: mark("flow", "word0") - fr(0.2),
    // Confirm is clicked four frames before the cut at 9.0 s.
    confirm: mark("flow", "click") - (fr(CUTS.confirm[1] - CUTS.confirm[0]) - 4),
    // 100% -> 80% lands on the beat at 9.5 s.
    strip: landed - fr(9.5 - CUTS.strip[0]),
    // The app steps its propagation every 315 ms; picking it up here puts the first test's
    // change to Stale on the beat at 11.0 s.
    graph: landed + 5,
    // The Verification row flips to "Conflict" on the beat at 13.0 s.
    caught: mark("catch", "conflict") - fr(13 - CUTS.caught[0]),
  };
  for (const [cut, f] of Object.entries(start)) if (f < 0) throw new Error(`${cut} needs ${-f} more frames of pre-roll`);

  const clipOf = { running: "running", twin: "twin", voice: "flow", confirm: "flow", strip: "flow", graph: "flow", caught: "catch" };

  /** Video time of a footage frame within a cut. */
  const at = (cut, footageFrame) => CUTS[cut][0] + (footageFrame - start[cut]) / FPS;

  const words = SENTENCE.split(" ").map((word, i) => ({ word, t: at("voice", mark("flow", `word${i}`)) }));

  const events = {
    hookPass: 0,
    hookWrong: 0.5,
    running: CUTS.running[0],
    twinHover: at("twin", mark("twin", "hover")),
    keydown: at("voice", mark("flow", "keydown")), // before the cut: the key is held when it opens
    words,
    keyup: at("voice", mark("flow", "keyup")), //   after the cut: still held when it closes
    click: at("confirm", mark("flow", "click")),
    stale: at("strip", landed),
    graphStale: [at("graph", landed + 20), at("graph", landed + 30)],
    rigPass: CUTS.caught[0],
    flagged: at("caught", mark("catch", "conflict")),
    lockup: LOCKUP_AT,
    outro: CUTS.outro[0],
  };

  /** Which footage frame the stage shows at video time t (null during hook and outro). */
  function footageAt(t) {
    for (const cut of Object.keys(clipOf)) {
      const [a, b] = CUTS[cut];
      if (t >= a - 1e-6 && t < b - 1e-6) {
        const clip = clipOf[cut];
        // The confirm cut holds on the click: the card closes a frame later, and the next cut
        // replays the commit from the status bar, so the card must not blink away first.
        const last = cut === "confirm" ? landed - 1 : meta.clips[clip].frames - 1;
        const frame = Math.min(last, start[cut] + Math.round((t - a) * FPS));
        return { cut, clip, frame, mouse: meta.clips[clip].mouse[frame] };
      }
    }
    return null;
  }

  return { start, events, footageAt, at, mark, rects: meta.rects, clipOf };
}
