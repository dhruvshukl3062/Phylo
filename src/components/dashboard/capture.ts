// In-app change capture: the push-to-talk state machine and its browser speech adapter.
// Nothing here writes project state. Capture ends in a draft the engineer must confirm.
import { matchDraft } from "../../lib/capture/matcher";
import type { CommitDraft, Component, DraftRequest, DraftResponse } from "../../types";

export type CaptureErrorCode = "unsupported" | "denied" | "network" | "no-speech" | "no-mic" | "unknown";

export const CAPTURE_ERRORS: Record<CaptureErrorCode, string> = {
  unsupported: "Voice capture isn't supported in this browser. Type the change instead.",
  denied: "Microphone access is blocked. Allow it in the browser's site settings, or type the change.",
  network: "The browser's speech service is unreachable. Type the change instead.",
  "no-speech": "Didn't catch anything. Hold to talk again, or type the change.",
  "no-mic": "No microphone was found. Type the change instead.",
  unknown: "Voice capture failed. Type the change instead.",
};

export interface CaptureState {
  /** ready: a final transcript is waiting to be turned into a draft. */
  phase: "idle" | "listening" | "finishing" | "ready";
  transcript: string;
  interim: string;
  error: CaptureErrorCode | null;
}

export type CaptureEvent =
  | { type: "start" }
  | { type: "result"; final: string; interim: string }
  | { type: "release" }
  | { type: "end" }
  | { type: "error"; code: CaptureErrorCode }
  | { type: "reset" };

export const initialCapture: CaptureState = { phase: "idle", transcript: "", interim: "", error: null };

export function captureReducer(state: CaptureState, event: CaptureEvent): CaptureState {
  const active = state.phase === "listening" || state.phase === "finishing";
  switch (event.type) {
    case "start":
      return { phase: "listening", transcript: "", interim: "", error: null };
    case "result":
      return active ? { ...state, transcript: event.final, interim: event.interim } : state;
    case "release":
      return state.phase === "listening" ? { ...state, phase: "finishing" } : state;
    case "end": {
      if (!active) return state;
      // The recognizer delivers its last words after stop(), so the draft waits for this event.
      const text = `${state.transcript} ${state.interim}`.replace(/\s+/g, " ").trim();
      return text ? { phase: "ready", transcript: text, interim: "", error: null } : { ...initialCapture, error: "no-speech" };
    }
    case "error":
      return { ...initialCapture, error: event.code };
    case "reset":
      return initialCapture;
  }
}

export function mapSpeechError(code: string): CaptureErrorCode | null {
  switch (code) {
    case "aborted":
      return null; // we cancelled it ourselves
    case "not-allowed":
    case "service-not-allowed":
      return "denied";
    case "network":
      return "network";
    case "no-speech":
      return "no-speech";
    case "audio-capture":
      return "no-mic";
    default:
      return "unknown";
  }
}

/** The part of the Web Speech API this app uses. Tests supply a fake. */
export interface SpeechRecognizerLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type RecognizerFactory = () => SpeechRecognizerLike;

export function browserRecognizerFactory(win: unknown): RecognizerFactory | null {
  const w = win as { SpeechRecognition?: new () => SpeechRecognizerLike; webkitSpeechRecognition?: new () => SpeechRecognizerLike } | undefined;
  const Ctor = w?.SpeechRecognition ?? w?.webkitSpeechRecognition;
  return Ctor ? () => new Ctor() : null;
}

/** One hold-to-talk session: start on press, stop on release, report through dispatch. */
export class VoiceSession {
  private recognizer: SpeechRecognizerLike | null = null;

  constructor(
    private readonly factory: RecognizerFactory | null,
    private readonly dispatch: (event: CaptureEvent) => void,
    private readonly lang = "en-US",
  ) {}

  get active(): boolean {
    return this.recognizer !== null;
  }

  start(): void {
    if (this.recognizer) return;
    if (!this.factory) {
      this.dispatch({ type: "error", code: "unsupported" });
      return;
    }
    const recognizer = this.factory();
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.lang = this.lang;
    recognizer.onresult = (event) => {
      let final = "";
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) final += `${result[0].transcript} `;
        else interim += result[0].transcript;
      }
      this.dispatch({ type: "result", final: final.trim(), interim: interim.trim() });
    };
    recognizer.onerror = (event) => {
      const code = mapSpeechError(event.error);
      if (!code) return;
      this.recognizer = null;
      this.dispatch({ type: "error", code });
    };
    recognizer.onend = () => {
      if (this.recognizer !== recognizer) return; // already reported as an error
      this.recognizer = null;
      this.dispatch({ type: "end" });
    };
    this.recognizer = recognizer;
    this.dispatch({ type: "start" });
    try {
      recognizer.start();
    } catch {
      this.recognizer = null;
      this.dispatch({ type: "error", code: "unknown" });
    }
  }

  /** Key or button released: let the recognizer finish its last words, then it fires onend. */
  release(): void {
    if (!this.recognizer) return;
    this.dispatch({ type: "release" });
    this.recognizer.stop();
  }

  cancel(): void {
    const recognizer = this.recognizer;
    this.recognizer = null;
    recognizer?.abort();
    this.dispatch({ type: "reset" });
  }
}

export const TALK_KEY = process.env.NEXT_PUBLIC_PHYLO_TALK_KEY || "`";

interface KeyLike {
  key: string;
  repeat?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: unknown;
}

export function isTypingTarget(target: unknown): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  if (!el) return false;
  return el.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName?.toUpperCase() ?? "");
}

/** Holding a key repeats keydown; only the first press starts a session, and never while typing. */
export function isTalkKeyPress(event: KeyLike, key = TALK_KEY): boolean {
  return event.key === key && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey && !isTypingTarget(event.target);
}

/**
 * Ask the server for a draft. Local projects have no server state, and a shared project
 * must still be capturable when the draft route is unreachable, so both use the same
 * deterministic matcher in the browser.
 */
export async function requestDraft(
  request: DraftRequest,
  components: readonly Component[],
  options: { local?: boolean; fetcher?: typeof fetch } = {},
): Promise<CommitDraft> {
  const offline = () => matchDraft(request.text, components, { selectedComponentId: request.selectedComponentId, engineerId: request.engineerId, source: request.source });
  if (options.local) return offline();
  try {
    const res = await (options.fetcher ?? fetch)("/api/commits/draft", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    if (!res.ok) return offline();
    return ((await res.json()) as DraftResponse).draft;
  } catch {
    return offline();
  }
}
