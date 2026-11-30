// The edit decision list. Shared by video.html (picture) and tools/events.mjs (sound),
// so a sound can never drift from the frame it belongs to.
//
// This is the 27 s cut: the judge's re-cut (judge_out/REPORT.md) with every caption held longer
// and the title card from the 10-second trial as the hook. Durations live only in this file:
// the picture, the sound, the renderer and the encoder all read them from here.
//
// 120 BPM: one beat is 0.5 s = 15 frames. Every cut is on a beat.
export const FPS = 30;
export const DURATION = 27;
export const BEAT = 0.5;

export const CUTS = {
  hook: [0, 3], //        "Software has Git." / "Hardware has “Who changed this?”"
  running: [3, 5.5], //   the rig's test in progress, in the terminal and in Phylo
  twin: [5.5, 7], //      pointer on the motor: "Front-left motor v1"
  voice: [7, 11.5], //    the spoken change, word by word, then held complete
  confirm: [11.5, 13.5], // draft card at the punch-in: "2 tests will go stale", Confirm
  strip: [13.5, 15.5], // 100% -> 80%, 2 Stale
  graph: [15.5, 18], //   the two downstream tests turn stale
  caught: [18, 25], //    rig reports PASSED, then Phylo's Conflict row; logo lockup from 23
  outro: [25, 27], //     logo
};

/** The hook's second line lands here (a beat). */
export const HOOK_LINE2_AT = 1;
/** The status bar sits at 100% for this long before it drops. */
export const STALE_AFTER = 0.5;
/** The rig's PASSED line is alone on screen for this long before Phylo flags it. */
export const FLAG_AFTER = 1;
/** When the logo lockup joins the payoff shot. */
export const LOCKUP_AT = 23;
/** The frame to use as the cover: the payoff with the lockup in. */
export const COVER_AT = 24;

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
    // Confirm is clicked four frames before the cut ends.
    confirm: mark("flow", "click") - (fr(CUTS.confirm[1] - CUTS.confirm[0]) - 4),
    // 100% -> 80% lands on the beat half a second into the cut.
    strip: landed - fr(STALE_AFTER),
    // The app steps its propagation every 315 ms; picking it up here puts the first test's
    // change to Stale on the beat half a second into the cut.
    graph: landed + 5,
    // The Verification row flips to "Conflict" on the beat one second into the cut.
    caught: mark("catch", "conflict") - fr(FLAG_AFTER),
  };
  for (const [cut, f] of Object.entries(start)) if (f < 0) throw new Error(`${cut} needs ${-f} more frames of pre-roll`);

  const clipOf = { running: "running", twin: "twin", voice: "flow", confirm: "flow", strip: "flow", graph: "flow", caught: "catch" };

  /** Video time of a footage frame within a cut. */
  const at = (cut, footageFrame) => CUTS[cut][0] + (footageFrame - start[cut]) / FPS;

  const words = SENTENCE.split(" ").map((word, i) => ({ word, t: at("voice", mark("flow", `word${i}`)) }));

  // The voice cut outlasts the take: it holds on the last frame with the key still down, so the
  // finished sentence stays up to be read.
  const voiceLast = mark("flow", "keyup") - 1;

  const events = {
    hookPass: 0,
    hookWrong: HOOK_LINE2_AT,
    running: CUTS.running[0],
    twinHover: at("twin", mark("twin", "hover")),
    keydown: at("voice", mark("flow", "keydown")), // before the cut: the key is held when it opens
    words,
    keyup: Math.max(CUTS.voice[1], at("voice", mark("flow", "keyup"))), // still held when the cut closes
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
        const last = cut === "confirm" ? landed - 1 : cut === "voice" ? voiceLast : meta.clips[clip].frames - 1;
        const frame = Math.min(last, start[cut] + Math.round((t - a) * FPS));
        return { cut, clip, frame, mouse: meta.clips[clip].mouse[frame] };
      }
    }
    return null;
  }

  return { start, events, footageAt, at, mark, rects: meta.rects, clipOf };
}
