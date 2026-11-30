"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { applyCommit, completeTest, simulateCommit, startTest } from "../../engine";
import type { UseProjectStateResult } from "../../hooks/useProjectState";
import type { ApiError, StateResponse } from "../../types";
import { editProject, replaceProjectModel, type LocalProject, type ProjectEdit, type ProjectModel } from "./project";
import { readProject, updateProject, watchProjects } from "./store";

const timestamp = () => ({ timestamp: new Date().toISOString() });
const creation = () => ({ id: crypto.randomUUID(), ...timestamp() });

function issue(error: unknown): ApiError {
  if (error instanceof Error) {
    return { error: error.message, code: "code" in error && typeof error.code === "string" ? error.code : "BROWSER_STORAGE" };
  }
  return { error: "Could not read browser storage.", code: "BROWSER_STORAGE" };
}

export function useLocalProject(id: string) {
  const [project, setProject] = useState<LocalProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const current = useRef<LocalProject | null>(null);

  const accept = useCallback((next: LocalProject) => {
    if (current.current && current.current.state.stateVersion >= next.state.stateVersion) return current.current;
    current.current = next;
    setProject(next);
    return next;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const saved = accept(await readProject(id));
      setError(null);
      return saved.state;
    } catch (error) {
      setError(issue(error));
      throw error;
    } finally {
      setLoading(false);
    }
  }, [accept, id]);

  useEffect(() => {
    const read = () => { void refresh().catch(() => {}); };
    read();
    const stop = watchProjects((projectId) => { if (id === projectId) read(); });
    window.addEventListener("focus", read);
    return () => {
      stop();
      window.removeEventListener("focus", read);
    };
  }, [id, refresh]);

  const save = useCallback(async <T,>(
    change: (project: LocalProject, expected: number) => { project: LocalProject; value: T }, asset?: Blob, expectedVersion?: number,
  ) => {
    const snapshot = current.current;
    if (!snapshot) throw new Error("Wait for the project to finish loading.");
    const expected = expectedVersion ?? snapshot.state.stateVersion;
    try {
      const saved = await updateProject(id, expected, (latest) => change(latest, expected), asset);
      accept(saved.project);
      return saved.value;
    } catch (error) {
      if (issue(error).code === "STATE_VERSION_CONFLICT") await refresh().catch(() => {});
      throw error;
    }
  }, [accept, id, refresh]);

  const run = useCallback(<T extends StateResponse>(op: (project: LocalProject, expected: number) => T) =>
    save((project, expected) => {
      const value = op(project, expected);
      return { project: { ...project, state: value.state }, value };
    }), [save]);

  const data: UseProjectStateResult = {
    state: project?.state ?? null, loading, error, refresh,
    commitChanges: (request) => run(({ state }, expectedStateVersion) => applyCommit(state, { ...request, expectedStateVersion }, creation())),
    simulateChanges: async (changes) => {
      if (!current.current) throw new Error("Wait for the project to finish loading.");
      return simulateCommit(current.current.state, changes);
    },
    startTest: (request) => run(({ state }, expectedStateVersion) => startTest(state, { ...request, action: "start", expectedStateVersion }, creation())),
    completeTest: (request) => run(({ state }, expectedStateVersion) => completeTest(state, { ...request, action: "complete", expectedStateVersion }, timestamp())),
  };

  return {
    project, data,
    edit: (change: ProjectEdit) => save((project) => ({ project: editProject(project, change), value: undefined })),
    attach: (model: ProjectModel, file: File, expectedVersion: number) =>
      save((project) => ({ project: replaceProjectModel(project, model), value: undefined }), file, expectedVersion),
  };
}
