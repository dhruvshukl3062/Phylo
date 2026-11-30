// Shared helpers for driving the real Phylo dashboard in a headless browser.
export const BASE = process.env.PHYLO_URL ?? "http://localhost:3230";
export const RIG = { authorization: "Bearer brag-ingest" };
export const SENTENCE = "I replaced the front left motor because the bearings were damaged";

/**
 * Stands in for the microphone. The capture bar builds its recognizer from
 * window.SpeechRecognition, so the real push-to-talk UI runs unchanged; the script
 * feeds it interim results through window.__speech.say(text).
 */
export const FAKE_SPEECH = `
(() => {
  let current = null;
  class FakeRecognition {
    constructor() { this.continuous = false; this.interimResults = false; this.lang = ""; this.onresult = null; this.onerror = null; this.onend = null; this._text = ""; }
    start() { current = this; }
    _emit(isFinal) {
      const alt = [{ transcript: this._text }];
      alt.isFinal = isFinal;
      this.onresult && this.onresult({ results: [alt] });
    }
    stop() { this._emit(true); const done = this.onend; current = null; setTimeout(() => done && done(), 0); }
    abort() { current = null; }
  }
  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
  window.__speech = { say(text) { if (current) { current._text = text; current._emit(false); } }, active() { return !!current; } };
})();
`;

/** Dev-only chrome that is not part of the product. */
export const HIDE_DEV = "nextjs-portal { display: none !important; }";

export async function reset(request) {
  const res = await request.post(`${BASE}/api/reset`, { headers: { "x-phylo-reset-key": "brag-reset" } });
  if (!res.ok()) throw new Error(`reset failed: ${res.status()}`);
}

export async function rigStart(request) {
  const res = await request.post(`${BASE}/api/ingest/test-runs`, {
    headers: RIG,
    data: { action: "start", test: "Drivetrain calibration", engineerId: "engineer-priya" },
  });
  if (res.status() !== 201) throw new Error(`rig start failed: ${res.status()} ${await res.text()}`);
  return (await res.json()).run;
}

export async function rigReport(request, runId) {
  const res = await request.post(`${BASE}/api/ingest/test-runs`, { headers: RIG, data: { action: "report", runId, result: "passed" } });
  if (!res.ok()) throw new Error(`rig report failed: ${res.status()} ${await res.text()}`);
  return res.json();
}
