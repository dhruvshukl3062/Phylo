-- Phylo hackathon schema: one row per project holding the full ProjectState as JSONB
-- (components, dependencies, tests, test runs, commits, engineers).
-- state_version is the optimistic-concurrency counter; the API writes with
--   UPDATE projects SET ... WHERE id = $1 AND state_version = $expected
-- so two concurrent writers can never both succeed. It is NOT the project revision
-- (that lives in state->'revision' and only changes on engineering commits).

create table if not exists public.projects (
  id            text primary key,
  state         jsonb   not null,
  state_version integer not null check (state_version >= 0),
  updated_at    timestamptz not null default now()
);

-- RLS on with no policies: anon/authenticated keys get nothing.
-- Only the server (service-role key, which bypasses RLS) reads and writes.
alter table public.projects enable row level security;
