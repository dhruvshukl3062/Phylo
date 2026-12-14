# Phylo backend setup

## 1. Database (Supabase, ~3 min)

1. Create a Supabase project.
2. In **SQL Editor**, run [schema.sql](schema.sql). It creates one table, `public.projects (id, state jsonb, state_version int, updated_at)`, with RLS on and no policies, so only the service role can touch it.
3. `cp .env.example .env.local` and fill in `SUPABASE_URL` (green **Connect** button, or Settings → Data API) and `SUPABASE_SERVICE_ROLE_KEY` (Settings → API Keys → **Secret keys**, `sb_secret_…`; the legacy `service_role` key also works; the publishable key won't). These are server-only: never add `NEXT_PUBLIC_` to them.
4. `npm run db:seed` inserts the demo robot state. If the row already exists it does nothing.
5. `npm run dev`

The whole `ProjectState` lives in `state` (components, dependencies, tests, test runs, commits, engineers). `state_version` is the concurrency counter. Mutations write with `UPDATE … WHERE id = ? AND state_version = <expected>`. When zero rows update, the request returns `409 STATE_VERSION_CONFLICT`. `revision` is a separate counter inside the JSON and only changes on engineering commits.

**No Supabase?** Set `PHYLO_STORE=memory` (dev only). State is kept in a single Node process and lost on restart. It is **not** shared persistence across server instances or serverless functions, and it is refused when `NODE_ENV=production`.

## 2. Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | yes (unless memory) | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes (unless memory) | Server-only DB key |
| `PHYLO_PROJECT_ID` | no (`phylo-demo`) | Row id in `projects` |
| `PHYLO_STORE` | no | `memory` = dev-only in-process store |
| `PHYLO_ENGINEER_TOKENS` | for MCP | `token=engineerId,…`; clients send `Authorization: Bearer <token>` |
| `PHYLO_DEMO_ENGINEER_SWITCHING` | on by default | **demo only**: token-less requests may act as any engineer or typed-in name. Set `false` to require tokens |
| `PHYLO_RESET_KEY` | no | Enables `POST /api/reset` (header `x-phylo-reset-key`) |

## 3. Engineer attribution (hackathon-grade, not production auth)

- **With a token** (MCP or scripts): the token resolves to an engineer. The body's `engineerId` must match it (`403 ENGINEER_MISMATCH`), and an unknown token gets `401 INVALID_CREDENTIALS`. The MCP server holds the token(s) for the engineer(s) it speaks for. There is no voice or biometric identification.
- **Without a token:** the request is rejected with `401 UNAUTHENTICATED`, unless demo switching is on (the default; `PHYLO_DEMO_ENGINEER_SWITCHING=false` turns it off). In that case the dashboard's engineer picker is trusted. This is a labelled demo feature.
- In both cases the engineer must exist in `state.engineers` (`403 UNKNOWN_ENGINEER`).

## 4. Status codes

`200` read/complete · `201` commit / test start · `400 INVALID_JSON | VALIDATION_ERROR` · `401/403` identity · `409 STATE_VERSION_CONFLICT` · `422` engine rejected input (e.g. unknown component) · `501 ENGINE_NOT_IMPLEMENTED` while `src/engine` is still placeholders · `503 STORE_NOT_CONFIGURED | PROJECT_NOT_SEEDED`. All errors are `{ "error": string, "code": string }`.

## 5. Manual API tests (bash, with `PHYLO_ENGINEER_TOKENS=tok-a=engineer-alex,tok-b=engineer-priya`)

```bash
B=http://localhost:3000/api
J='content-type: application/json'

# Read the initial state (note stateVersion)
curl -s $B/state | jq '.state | {revision, stateVersion}'

# Engineer A starts drivetrain calibration (expectedStateVersion = current)
curl -s -X POST $B/tests -H "$J" -H 'authorization: Bearer tok-a' \
  -d '{"action":"start","testId":"drivetrain-calibration","engineerId":"engineer-alex","expectedStateVersion":0}' | jq '.run'
# -> copy run.id

# Engineer B commits a motor replacement
curl -s -X POST $B/commits -H "$J" -H 'authorization: Bearer tok-b' \
  -d '{"engineerId":"engineer-priya","message":"Replace front-left motor","reason":"Bearing noise","changes":[{"componentId":"front-left-motor","action":"replace"}],"expectedStateVersion":1}' | jq '.commit'

# Engineer A completes calibration (engine flags status "conflict": motor changed mid-run)
curl -s -X POST $B/tests -H "$J" -H 'authorization: Bearer tok-a' \
  -d '{"action":"complete","runId":"<run.id>","engineerId":"engineer-alex","result":"passed","expectedStateVersion":2}' | jq '.run'

# What-if simulation (read-only: stateVersion is unchanged afterwards)
curl -s -X POST $B/simulate -H "$J" -d '{"changes":[{"componentId":"imu","action":"replace"}]}' | jq
curl -s $B/state | jq '.state.stateVersion'

# Conflicting write: reuse an old expectedStateVersion -> HTTP 409 STATE_VERSION_CONFLICT
curl -s -w '\n%{http_code}\n' -X POST $B/commits -H "$J" -H 'authorization: Bearer tok-b' \
  -d '{"engineerId":"engineer-priya","message":"stale","changes":[{"componentId":"camera","action":"replace"}],"expectedStateVersion":0}'

# Demo reset (only if PHYLO_RESET_KEY is set). stateVersion keeps increasing so clients accept it.
curl -s -X POST $B/reset -H 'x-phylo-reset-key: <key>' | jq '.state.stateVersion'
```

Automated: `npm test` (`src/lib/backend.test.ts`, which uses a fake engine and the memory store). On Windows, run it from a path with an uppercase drive letter (`cd C:\...`). From `c:\...`, vitest loads twice and fails with "failed to find the runner".

## 6. Frontend

`useProjectState()` from `src/hooks/useProjectState.ts` polls `GET /api/state` every 1.5s. It pauses while the tab is hidden, never runs overlapping GETs, and ignores any response with a lower `stateVersion` than the one shown. Mutations apply the response state immediately. On a `409` the hook refetches and rejects with an `ApiRequestError` (`.code`, `.status`). `loading` is true for the initial load and explicit `refresh()` calls, not for background polls, so the UI doesn't flicker.
