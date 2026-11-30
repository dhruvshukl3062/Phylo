"use client";

import { AlertTriangle, CornerDownLeft, Loader2, Mic, X } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";

import type { Component, Engineer } from "../../types";
import {
  browserRecognizerFactory, CAPTURE_ERRORS, captureReducer, initialCapture, isTalkKeyPress, TALK_KEY, VoiceSession,
  type RecognizerFactory,
} from "./capture";
import { Avatar, Button } from "./ui";

/**
 * Persistent "Log change" bar. Typing always works; holding the mic button or the talk
 * key dictates through the browser's speech recognition. Either way the result is only
 * a draft: `children` is where the caller renders the card the engineer confirms.
 */
export function CaptureBar({
  selected,
  acting,
  drafting,
  disabled,
  resetSignal,
  onClearSelected,
  onSubmit,
  recognizerFactory,
  children,
}: {
  selected?: Component;
  acting?: Engineer;
  drafting: boolean;
  disabled?: boolean;
  /** Changes when a draft was committed, so the described change is cleared from the box. */
  resetSignal?: number;
  onClearSelected: () => void;
  onSubmit: (text: string, source: "voice" | "typed") => void;
  /** Tests inject a fake. Defaults to the browser's SpeechRecognition. */
  recognizerFactory?: RecognizerFactory | null;
  children?: ReactNode;
}) {
  const [capture, dispatch] = useReducer(captureReducer, initialCapture);
  const [text, setText] = useState("");
  const [supported, setSupported] = useState(true);
  const session = useRef<VoiceSession | null>(null);
  const submit = useRef(onSubmit);
  submit.current = onSubmit;
  const blocked = disabled || drafting;

  useEffect(() => {
    const factory = recognizerFactory === undefined ? browserRecognizerFactory(window) : recognizerFactory;
    setSupported(factory !== null);
    session.current = new VoiceSession(factory, dispatch, navigator.language || "en-US");
    return () => session.current?.cancel();
  }, [recognizerFactory]);

  useEffect(() => setText(""), [resetSignal]);

  // A finished dictation becomes a draft request, exactly like pressing Enter on typed text.
  useEffect(() => {
    if (capture.phase !== "ready") return;
    setText(capture.transcript);
    submit.current(capture.transcript, "voice");
    dispatch({ type: "reset" });
  }, [capture]);

  useEffect(() => {
    if (blocked) return;
    const down = (e: KeyboardEvent) => {
      if (!isTalkKeyPress(e)) return;
      e.preventDefault();
      session.current?.start();
    };
    const up = (e: KeyboardEvent) => e.key === TALK_KEY && session.current?.release();
    const blur = () => session.current?.release();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [blocked]);

  const listening = capture.phase === "listening" || capture.phase === "finishing";
  const live = useMemo(() => `${capture.transcript} ${capture.interim}`.trim(), [capture]);
  const send = () => {
    const value = text.trim();
    if (value && !blocked) onSubmit(value, "typed");
  };

  return (
    <div className="relative z-20 shrink-0 border-t border-line bg-panel" data-capture-phase={capture.phase}>
      {children && <div className="absolute bottom-full left-0 w-full max-w-[560px] px-2 pb-2 sm:left-3 sm:px-0">{children}</div>}

      {capture.error && (
        <p role="alert" className="flex items-center gap-2 border-b border-line bg-warn/[0.06] px-3 py-1 text-[11.5px] text-muted">
          <AlertTriangle size={12} className="shrink-0 text-warn" aria-hidden />
          <span className="min-w-0 flex-1">{CAPTURE_ERRORS[capture.error]}</span>
          <button type="button" onClick={() => dispatch({ type: "reset" })} aria-label="Dismiss voice message" className="grid h-5 w-5 place-items-center rounded-[4px] hover:bg-hover">
            <X size={11} />
          </button>
        </p>
      )}

      <form
        className="flex h-11 items-center gap-2 px-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <button
          type="button"
          disabled={blocked}
          aria-label={supported ? "Hold to talk" : "Voice capture is not supported in this browser"}
          aria-pressed={listening}
          title={supported ? `Hold to talk (or hold ${TALK_KEY})` : "Voice capture is not supported in this browser"}
          onPointerDown={(e) => {
            e.preventDefault();
            session.current?.start();
          }}
          onPointerUp={() => session.current?.release()}
          onPointerLeave={() => session.current?.release()}
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-colors disabled:opacity-40 ${
            listening ? "border-bad/60 bg-bad/15 text-bad" : supported ? "border-line bg-raised text-fg hover:bg-hover" : "border-line bg-raised text-faint"
          }`}
        >
          <Mic size={13} className={listening ? "animate-pulse" : undefined} aria-hidden />
        </button>

        <label className="flex min-w-0 flex-1 items-center gap-2">
          <span className="hidden shrink-0 text-[12px] font-medium text-fg sm:inline">Log change</span>
          <input
            value={listening ? live : text}
            readOnly={listening}
            disabled={disabled}
            onChange={(e) => setText(e.target.value)}
            aria-label="Describe a hardware change"
            placeholder={listening ? "Listening…" : `Describe what changed, e.g. "replaced the front-left motor because the bearings were damaged"`}
            className={`h-7 min-w-0 flex-1 rounded-[5px] border bg-bg px-2 text-[12.5px] outline-none placeholder:text-faint focus:border-accent/60 ${listening ? "border-bad/40 text-muted" : "border-line text-fg"}`}
          />
        </label>

        {selected && (
          <span className="hidden h-6 max-w-[200px] shrink-0 items-center gap-1 rounded-[5px] border border-line bg-raised pr-0.5 pl-2 text-[11.5px] text-muted md:flex" title="The selected component is used for this change">
            <span className="truncate">
              About <span className="text-fg">{selected.name}</span>
            </span>
            <button type="button" onClick={onClearSelected} aria-label="Clear selected component" className="grid h-5 w-5 place-items-center rounded-[4px] hover:bg-hover">
              <X size={11} />
            </button>
          </span>
        )}
        {acting && (
          <span className="hidden shrink-0 items-center gap-1.5 text-[11.5px] text-faint lg:flex" title="Logged as the acting engineer">
            as <Avatar engineer={acting} size={18} />
          </span>
        )}

        <Button type="submit" variant="primary" disabled={blocked || listening || !text.trim()} ariaLabel="Draft change">
          {drafting ? <Loader2 size={11} className="animate-spin" aria-hidden /> : <CornerDownLeft size={11} aria-hidden />}
          Draft
        </Button>
        <span className="hidden shrink-0 font-mono text-[10.5px] text-faint xl:inline">
          hold <kbd className="rounded-[3px] border border-line bg-raised px-1">{TALK_KEY}</kbd> to talk
        </span>
      </form>
    </div>
  );
}
