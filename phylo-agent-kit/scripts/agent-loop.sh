#!/usr/bin/env bash
# Runs Claude Code headless, one PLAN.md task per iteration, until done or blocked.
# Usage: MAX_ITERS=12 ./scripts/agent-loop.sh
set -euo pipefail

MAX_ITERS="${MAX_ITERS:-12}"
LOG=".phylo-loop.log"

command -v claude >/dev/null || { echo "Claude Code CLI not found (npm i -g @anthropic-ai/claude-code)"; exit 1; }

branch="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$branch" == "main" || "$branch" == "master" ]]; then
  echo "Refusing to run on $branch. Create a branch first: git checkout -b phylo-capture"
  exit 1
fi

for i in $(seq 1 "$MAX_ITERS"); do
  echo "=== iteration $i / $MAX_ITERS  ($(date +%H:%M:%S)) ===" | tee -a "$LOG"

  out="$(claude -p "/phylo-next" \
          --permission-mode acceptEdits \
          --max-turns 80 \
          --allowedTools "Read" "Edit" "Write" "Glob" "Grep" "Task" "Agent" \
            "Bash(git:*)" "Bash(npm:*)" "Bash(npx:*)" "Bash(pnpm:*)" "Bash(yarn:*)" \
            "Bash(node:*)" "Bash(ls:*)" "Bash(cat:*)" "Bash(grep:*)" "Bash(curl:*)" \
          2>&1 | tee -a "$LOG")" || true

  # Only the final non-empty line is a signal. The same words appear earlier in the
  # transcript whenever the agent quotes its instructions.
  last="$(grep -v '^[[:space:]]*$' <<<"$out" | tail -n 1)"

  case "$last" in
    *ALL_TASKS_COMPLETE*) echo "All tasks complete."; exit 0 ;;
    *BLOCKED:*)           echo "Agent is blocked. See PROGRESS.md (## Blocked)."; exit 2 ;;
    *TASK_DONE*)          ;;
    *) echo "Iteration ended without TASK_DONE (turn limit or error). Check $LOG."; exit 3 ;;
  esac
done

echo "Hit MAX_ITERS=$MAX_ITERS. Re-run to continue."
