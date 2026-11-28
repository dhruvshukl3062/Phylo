"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { EngineeringCommit, ProjectState } from "../../types";
import { latestCommit } from "./graph-model";

export function usePropagationTimeline(state: ProjectState, commit: EngineeringCommit | undefined, lastStage: number) {
  const reduceMotion = useReducedMotion();
  const previous = useRef(state);
  const [transition, setTransition] = useState<{ id: string; from: ProjectState }>();
  const [phase, setPhase] = useState(0);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = state;
    const previousCommit = latestCommit(from);
    if (commit?.id === previousCommit?.id) return;

    const isNew = commit && commit.revision > (previousCommit?.revision ?? -1);
    setTransition(isNew ? { id: commit.id, from } : undefined);
    setPhase(0);
  }, [commit, state]);

  const active = transition?.id === commit?.id ? transition : undefined;
  const activeId = active?.id;

  useEffect(() => {
    if (!activeId || reduceMotion || lastStage === 0) return;
    const step = Math.min(315, 2200 / lastStage);
    const timers = Array.from({ length: lastStage }, (_, index) => (
      window.setTimeout(() => setPhase(index + 1), step * (index + 1))
    ));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [activeId, lastStage, reduceMotion]);

  return {
    phase: active && !reduceMotion ? phase : lastStage,
    animateId: reduceMotion ? undefined : activeId,
    reduceMotion: !!reduceMotion,
    from: reduceMotion ? undefined : active?.from,
  };
}

