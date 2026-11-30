import { describe, expect, it, vi } from "vitest";
import { createInitialProjectState } from "../../../data/robot";
import {
  browserRecognizerFactory, captureReducer, initialCapture, isTalkKeyPress, mapSpeechError, requestDraft, VoiceSession,
  type CaptureEvent, type CaptureState, type SpeechRecognizerLike,
} from "../capture";

class FakeRecognizer implements SpeechRecognizerLike {
  continuous = false;
  interimResults = false;
  lang = "";
  onresult: SpeechRecognizerLike["onresult"] = null;
  onerror: SpeechRecognizerLike["onerror"] = null;
  onend: SpeechRecognizerLike["onend"] = null;
  started = false;
  stopped = false;
  start() { this.started = true; }
  stop() { this.stopped = true; }
  abort() { this.onerror?.({ error: "aborted" }); }
  say(...parts: [string, boolean][]) {
    this.onresult?.({ results: parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) });
  }
}

function harness(factory: (() => FakeRecognizer) | null = () => new FakeRecognizer()) {
  let state: CaptureState = initialCapture;
  let recognizer: FakeRecognizer | undefined;
  const events: CaptureEvent[] = [];
  const session = new VoiceSession(
    factory && (() => (recognizer = factory())),
    (event) => {
      events.push(event);
      state = captureReducer(state, event);
    },
  );
  return { session, events, get state() { return state; }, get recognizer() { return recognizer!; } };
}

describe("push-to-talk session", () => {
  it("shows a live transcript and waits for the final words after release", () => {
    const h = harness();
    h.session.start();
    expect(h.state.phase).toBe("listening");
    expect(h.recognizer).toMatchObject({ started: true, continuous: true, interimResults: true });

    h.recognizer.say(["I replaced the", false]);
    expect(h.state).toMatchObject({ transcript: "", interim: "I replaced the" });

    h.session.release();
    expect(h.state.phase).toBe("finishing"); // not ready yet: the last words have not arrived
    expect(h.recognizer.stopped).toBe(true);

    h.recognizer.say(["I replaced the front left motor", true]);
    h.recognizer.onend?.();
    expect(h.state).toEqual({ phase: "ready", transcript: "I replaced the front left motor", interim: "", error: null });
    expect(h.session.active).toBe(false);
  });

  it("keeps interim words if the recognizer ends without finalizing them", () => {
    const h = harness();
    h.session.start();
    h.recognizer.say(["replaced the", true], ["lidar", false]);
    h.session.release();
    h.recognizer.onend?.();
    expect(h.state).toMatchObject({ phase: "ready", transcript: "replaced the lidar" });
  });

  it("reports silence instead of drafting nothing", () => {
    const h = harness();
    h.session.start();
    h.session.release();
    h.recognizer.onend?.();
    expect(h.state).toMatchObject({ phase: "idle", error: "no-speech" });
  });

  it.each([
    ["not-allowed", "denied"],
    ["service-not-allowed", "denied"],
    ["network", "network"],
    ["audio-capture", "no-mic"],
    ["bad-grammar", "unknown"],
  ])("maps the %s speech error to %s", (error, code) => {
    const h = harness();
    h.session.start();
    h.recognizer.onerror?.({ error });
    h.recognizer.onend?.(); // browsers fire onend after onerror; it must not overwrite the error
    expect(h.state).toMatchObject({ phase: "idle", error: code });
    expect(mapSpeechError("aborted")).toBeNull();
  });

  it("says so when the browser has no speech recognition", () => {
    const h = harness(null);
    h.session.start();
    expect(h.state).toMatchObject({ phase: "idle", error: "unsupported" });
    expect(browserRecognizerFactory({})).toBeNull();
    expect(browserRecognizerFactory({ webkitSpeechRecognition: FakeRecognizer })).toBeTypeOf("function");
  });

  it("ignores a second start while one session is running, and cancels cleanly", () => {
    const h = harness();
    h.session.start();
    h.session.start();
    expect(h.events.filter((e) => e.type === "start")).toHaveLength(1);
    h.session.cancel();
    expect(h.state).toEqual(initialCapture);
  });
});

describe("talk hotkey", () => {
  it("fires once per hold and never while typing", () => {
    expect(isTalkKeyPress({ key: "`" })).toBe(true);
    expect(isTalkKeyPress({ key: "`", repeat: true })).toBe(false);
    expect(isTalkKeyPress({ key: "`", metaKey: true })).toBe(false);
    expect(isTalkKeyPress({ key: "a" })).toBe(false);
    expect(isTalkKeyPress({ key: "`", target: { tagName: "INPUT" } })).toBe(false);
    expect(isTalkKeyPress({ key: "`", target: { tagName: "textarea" } })).toBe(false);
    expect(isTalkKeyPress({ key: "`", target: { tagName: "DIV", isContentEditable: true } })).toBe(false);
    expect(isTalkKeyPress({ key: "`", target: { tagName: "BUTTON" } })).toBe(true);
    expect(isTalkKeyPress({ key: "F8" }, "F8")).toBe(true);
  });
});

describe("requestDraft", () => {
  const { components } = createInitialProjectState();
  const request = { text: "replaced the front left motor", engineerId: "engineer-alex", source: "typed" as const };

  it("returns the server's draft", async () => {
    const fetcher = vi.fn(async () => Response.json({ draft: { componentId: "imu", parser: "llm" } }));
    expect(await requestDraft(request, components, { fetcher })).toMatchObject({ componentId: "imu", parser: "llm" });
    expect(fetcher).toHaveBeenCalledWith("/api/commits/draft", expect.objectContaining({ method: "POST" }));
  });

  it("drafts in the browser for local projects and when the server is unreachable", async () => {
    const never = vi.fn(async () => Response.json({}));
    expect(await requestDraft(request, components, { local: true, fetcher: never })).toMatchObject({ componentId: "front-left-motor", parser: "matcher" });
    expect(never).not.toHaveBeenCalled();

    const down = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    expect(await requestDraft(request, components, { fetcher: down })).toMatchObject({ componentId: "front-left-motor", parser: "matcher" });
    const erroring = vi.fn(async () => new Response("nope", { status: 503 }));
    expect(await requestDraft(request, components, { fetcher: erroring })).toMatchObject({ componentId: "front-left-motor" });
  });
});
