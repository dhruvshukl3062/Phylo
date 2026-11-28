"use client";

// Single switch between the real backend hook (Developer 4) and the temporary
// dev mock. The choice is fixed at build time so hook order never changes.
import { useProjectState, type UseProjectStateResult } from "../../hooks/useProjectState";
import { useMockProjectState } from "./dev/useMockProjectState";

export const USING_DEV_MOCK = process.env.NEXT_PUBLIC_PHYLO_MOCK === "1";

export const useDashboardState: () => UseProjectStateResult = USING_DEV_MOCK
  ? useMockProjectState
  : useProjectState;
