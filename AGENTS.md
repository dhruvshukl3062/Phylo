# Phylo — Git for Physical Engineering

## Project Overview

Phylo is a voice-native engineering version control and verification platform being built by five developers during a six-hour hackathon.

Physical engineering changes can invalidate previously successful tests. Phylo tracks component changes, dependencies, verification results and engineering history automatically.

Core principle: A completed test is not necessarily a currently valid test.

## Core Features

- **In-app capture:** Engineers describe physical changes by voice or text inside Phylo. Phylo drafts a structured engineering commit, and the engineer confirms it before anything is written. Test rigs and device telemetry report through the ingestion API. The MCP server in `mcp/` remains an optional adapter over the same HTTP API.
- **Engineer attribution:** Commits are attributed to authenticated engineer identities. Phylo does not identify engineers by voice.
- **Engineering commits:** Store author, timestamp, modified components, reason, previous versions, new versions and affected tests.
- **Dependency graph:** A directed graph connecting physical components, subsystems and verification tests.
- **Automatic invalidation:** Use BFS or DFS to propagate component changes through downstream dependencies. Mark affected verification tests as stale without invalidating unrelated tests.
- **Version tracking:** Maintain component versions, project revisions and historical verification results.
- **Conflict detection:** When an engineer starts a test, snapshot relevant component versions. If another engineer modifies a relevant component before completion, retain the test result but flag it as conflicting and invalid for the current configuration.
- **What-if simulations:** Predict affected components, invalidated tests and estimated retesting time without modifying actual project state.
- **Live synchronization:** All engineers see the same project state, dependency graph and commit history.

## Example Demo

1. A robot begins with all verification tests valid.
2. Engineer A starts drivetrain calibration.
3. Engineer B verbally reports replacing the front-left motor.
4. Phylo drafts an attributed engineering commit and Engineer B confirms it.
5. The motor version increments and downstream verification tests become stale.
6. The dependency graph animates the propagation.
7. Engineer A reports passing calibration, but Phylo detects that relevant hardware changed during testing.
8. An engineer asks a hypothetical question about replacing another component. Phylo displays the projected impact without modifying project state.

## Technology Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- React Flow
- Dagre
- Motion
- Lucide React
- Supabase
- Model Context Protocol SDK
- Zod
- Vitest
- Web Speech API

## Team Ownership

1. Capture/MCP: mcp/
2. Engineering engine: src/engine/, src/data/robot.ts, tests/
3. Visualization: src/components/visualization/, public/models/
4. Backend: src/app/api/, src/lib/, src/hooks/, supabase/
5. Dashboard: src/components/dashboard/, src/app/page.tsx, src/app/globals.css

Shared TypeScript contracts live in [src/types/index.ts](src/types/index.ts). See [docs/API.md](docs/API.md) for HTTP and dashboard hook contracts and [docs/ENGINE.md](docs/ENGINE.md) for dependency and engine contracts. Coordinate changes to shared interfaces before implementation.

## Design Direction

Professional dark engineering dashboard inspired by modern developer tools. Interactive dependency graph with animated propagation, green valid states, amber stale states and red failed/conflict states. Include an engineering commit timeline, verification panel, simulation panel and robot visualization.

## Engineering Requirements

- Keep the dependency engine deterministic and independent of AI.
- Use AI for natural-language interpretation, not determining verification validity.
- Preserve historical commits and test results.
- Prevent concurrent updates from silently overwriting project state.
- Simulations must never mutate real state.
- Never expose database secrets to frontend code.
- Keep features practical within the six-hour hackathon.
- Do not modify another teammate's assigned files without coordination.
- Prioritize a reliable end-to-end demo over unnecessary features.
- Phylo tracks verification state; it does not physically perform tests or certify hardware safety.

## Hackathon Rubric

- Technical implementation: 30%
- Impact: 25%
- Innovation: 20%
- UI/UX: 15%
- Pitch: 10%

The primary innovation is voice-native engineering commits combined with automatic dependency invalidation, version-aware verification and real-time conflict detection.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
