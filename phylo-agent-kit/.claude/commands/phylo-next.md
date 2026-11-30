---
description: Do exactly one unchecked task from PLAN.md, verify it, commit it, tick it.
---

You are working through `PLAN.md` one task per run. Follow these steps in order.

1. **Orient.** Read `PLAN.md`, `PROGRESS.md` (create it if missing) and, if it exists,
   `docs/ARCHITECTURE_NOTES.md`. Run `git status --porcelain`. If tracked files are
   modified with changes you didn't make in this run, stop and print
   `BLOCKED: dirty working tree` as the last line. Untracked files you don't own
   (`.DS_Store`, `brag-output*/`, logs) are not a reason to stop: leave them alone.
2. **Pick.** Take the first task whose box is `- [ ]`. If none remain, print
   `ALL_TASKS_COMPLETE` and stop.
3. **Implement only that task.** Keep diffs focused. Match existing patterns, naming and
   styling. Don't start the next task. Don't add dependencies unless the task needs them.
   Never commit secrets: read keys from env and document them in `.env.example`.
4. **Verify.** Run the check commands from `docs/ARCHITECTURE_NOTES.md` (typecheck,
   unit tests, build; e2e when the task touches the demo path). Run anything that
   writes state against `PHYLO_STORE=memory`, never the shared Supabase row. Fix
   failures. If still red after 3 genuine attempts, go to step 7.
5. **Review.** Stage only the files this task touched by path (`git add <paths>`),
   so new files are visible to the reviewer. Then use the `phylo-reviewer` subagent
   with the task's acceptance criteria. Address every "must fix" item, then re-run
   step 4.
6. **Record.**
   - Tick the box in `PLAN.md` (`- [x]`).
   - Append to `PROGRESS.md`: the task id, what changed (files), how it was verified, and
     any follow-ups or assumptions.
   - `git add <the paths you changed> && git commit -m "<task id>: <summary>"`. Never
     `git add -A`: the tree holds untracked files that must not be committed.
   - Print `TASK_DONE <task id>` as the last line of your reply.
7. **If blocked** (missing info, a needed credential, a decision only the human can
   make, or checks still failing): write the reason and what you tried under a
   `## Blocked` heading in `PROGRESS.md`, leave the box unticked, commit nothing broken
   (stash or revert partial work), and print `BLOCKED: <one-line reason>` as the last
   line of your reply.

The loop script reads only your last line, so `TASK_DONE`, `BLOCKED:` and
`ALL_TASKS_COMPLETE` must each be the final line when they apply.
