"use client";

import { useEffect, useRef, useState } from "react";

import type { EngineeringCommit, ProjectState } from "../../types";
import { sortCommitsDesc } from "./lib";

/** Re-renders periodically so relative timestamps stay fresh. */
export function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export interface Arrivals {
  /** Commit IDs received after the first snapshot, newest first. */
  newCommitIds: Set<string>;
  /** Most recent commit received live, kept for a few seconds for feedback. */
  propagation: EngineeringCommit | null;
}

/**
 * Tracks commits that arrive after the dashboard first loaded, so the timeline
 * can mark them and the workspace can show propagation feedback.
 */
export function useArrivals(state: ProjectState | null, holdMs = 9_000): Arrivals {
  const known = useRef<Set<string> | null>(null);
  const [newCommitIds, setNew] = useState<Set<string>>(() => new Set());
  const [propagation, setPropagation] = useState<EngineeringCommit | null>(null);

  useEffect(() => {
    if (!state) return;
    if (known.current === null) {
      known.current = new Set(state.commits.map((c) => c.id));
      return;
    }
    const fresh = sortCommitsDesc(state.commits).filter((c) => !known.current!.has(c.id));
    if (fresh.length === 0) return;
    fresh.forEach((c) => known.current!.add(c.id));
    setNew((prev) => new Set([...fresh.map((c) => c.id), ...prev]));
    setPropagation(fresh[0]);
  }, [state]);

  useEffect(() => {
    if (!propagation) return;
    const id = setTimeout(() => setPropagation(null), holdMs);
    return () => clearTimeout(id);
  }, [propagation, holdMs]);

  return { newCommitIds, propagation };
}

export function useStoredState<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored) setValue(stored as T);
    } catch {
      /* storage unavailable */
    }
  }, [key]);
  const update = (v: T) => {
    setValue(v);
    try {
      window.localStorage.setItem(key, v);
    } catch {
      /* storage unavailable */
    }
  };
  return [value, update];
}
