# Phylo agent kit

Copy everything here into the root of your Phylo repo (merge `.claude/` if you already
have one).

```
PLAN.md                          task list with acceptance criteria (edit freely)
.claude/commands/phylo-next.md   one-task-per-run instructions
.claude/agents/phylo-reviewer.md read-only reviewer subagent
scripts/agent-loop.sh            headless loop
```

## Run it

```bash
printf '.DS_Store\n.phylo-loop.log\n' >> .gitignore
git checkout -b phylo-capture
chmod +x scripts/agent-loop.sh
export ANTHROPIC_API_KEY=...        # also used by the app's draft parser (T2)
export PHYLO_STORE=memory           # checks must not write to the shared Supabase row
./scripts/agent-loop.sh             # or MAX_ITERS=3 to do a few tasks at a time
```

`mcp/` belongs to a teammate and is out of scope for every task. The plan removes
VoiceOS from the product, not the MCP adapter.

Every task ends in its own git commit, so you can review with `git log -p` and roll back
any single task with `git revert`.

## Prefer to watch it?

Open `claude` in the repo and type `/phylo-next`. It does one task, and you approve
each step. Running T0 and T1 interactively first is a good way to check the agent
understood your codebase before you let it loop.

## When it stops

- `BLOCKED:` → read `PROGRESS.md`, answer or fix the issue, re-run.
- No `TASK_DONE` → it probably hit the turn limit on a big task. Re-run (it resumes from
  the unticked box), or split the task in `PLAN.md`.
