---
name: complete-task
description: "Run a task end to end (plan → code → review → test → docs → commit/push). Only when the user asks to complete a task."
disable-model-invocation: true
---

# /complete-task - Full Automated Task Completion

## Usage

```bash
/complete-task                             # Complete the auto-detected task
/complete-task TASK-001                    # Complete single task (TODO → DONE)
/complete-task TASK-001 --parallel         # Allow parallel with other tasks
/complete-task --all                       # Complete all TODO tasks sequentially
/complete-task --all --parallel            # Complete all TODO tasks in parallel
```

Task ID is optional (auto-detect, `3` = `TASK-003`): no ID = task in progress in this session, else most recently updated non-DONE task; several candidates = ask.

## Executor mode (no flags needed)

Resolve the mode with `${CLAUDE_PLUGIN_ROOT}/scripts/agent-mode.sh` (env first, then only the `AGENT_*` keys of `.env`, default `hybrid`; `${CLAUDE_PLUGIN_ROOT}/scripts/agent-mode.sh TEST` gives the executor of a role):

- `hybrid` (default): Claude Code is always the orchestrator. Phase 1 (implementation) and Phase 3 (testing) run on opencode via `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-run.sh`; Phase 2 (review) and Phase 4 (docs) stay on Claude agents. Models come from PROJECT.md `opencode.agent-models`.
- `claude`: all phases on Claude agents.
- Per-phase override: `AGENT_EXECUTOR_CODE_IMPLEMENTATION|CODE_REVIEW|TEST|DOCUMENTATION=opencode|claude`.
- `--via opencode` / `--via claude` = one-off override of the mode for this run.

### Running a phase on opencode (reliable protocol)

1. Start the watcher once per session, AFTER `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-server.sh start` (a watcher started before the server is up exits at once with `server-down`): `Monitor` on `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-watch.sh` (each stdout line = failed/blocked/idle notification for sessions started by `opencode-run.sh` only; progress is read on demand with `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-status.sh [ID]`; `AGENT_TASK=TASK-ID` in env).
2. Run the phase in the background with a timeout and an expected artifact, e.g. `AGENT_TASK=TASK-ID AGENT_PHASE=test AGENT_ARTIFACT=docs/tasks/TASK-ID/handoff/test-to-docs.md OPENCODE_RUN_TIMEOUT=1800 ${CLAUDE_PLUGIN_ROOT}/scripts/opencode-run.sh test "<prompt pointing at docs/tasks/TASK-ID files>"` with `run_in_background`. Do not poll; the completion notice wakes you.
3. On completion read the exit code and the last lines of `.agent-bridge/events.jsonl` (`done` or `failed`). Exit 0 = `done`; 124 timeout, 125 server could not start, 126 artifact missing, other = opencode failure.
4. Verify from files, never from the agent's claim: the handoff/test report exists and says what is claimed; run the build/tests yourself if cheap.
5. Failure path (event `failed` or `blocked`): retry once (`opencode-server.sh status`, restart only if dead, rerun; the wrapper already aborted the old server-side session) -> if it fails again, run that phase manually on Claude (fallback executor) -> if that is impossible, skip the phase, write the reason in the `Blockers` section of `docs/tasks/ID/task.md` and report to the user. Max 1 retry per phase. `blocked: stalled` = no agent activity for `AGENT_STALL_SECONDS`: check `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-status.sh ID`, then treat as failed. A `blocked: question …` or `blocked: permission …` event is NOT a failure: the agent is waiting on an answer. Answer it in place with `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-answer.sh` (yourself if it is within the authority already given, else `AskUserQuestion` first), never abort + rerun for it; see "Answering a waiting agent" in `/opencode`. Re-arm the watcher `Monitor` at every 30-min expiry while a phase runs.
6. Claude pushes git itself (opencode `git push` is denied by design).

## What This Command Does

Orchestrates the complete multi-agent workflow automatically:

```
[1] Code Implementation Phase
    ├─ Spawns Code Implementation Agent
    ├─ Implements feature with unit tests, commits to feature branch
    └─ Status: TODO → IN_REVIEW

[2] Code Review Phase
    ├─ Spawns Code Review Agent
    ├─ Reviews code, creates review report
    └─ APPROVED → IN_TESTING | CHANGES_REQUESTED → loop back to [1]

[3] Testing Phase
    ├─ Spawns Test Agent
    ├─ Creates API, integration, business rule, E2E tests
    └─ ALL PASS → DOCUMENTING | ANY FAIL → loop back to [1]

[4] Documentation Phase
    ├─ Spawns Documentation Agent
    ├─ Generates functional design document → docs/tasks/TASK-ID/deliveries/final-specs/[feature-name]-functional-design.md
    │   └─ Uses template: ${CLAUDE_PLUGIN_ROOT}/templates/specs/functional-design-template.md (Vietnamese, natural language)
    ├─ Updates API specs → docs/tasks/TASK-ID/deliveries/api-specs/
    ├─ Updates architecture, configuration, troubleshooting docs
    └─ Status: DOCUMENTING → DONE
```

Resumes from current status if task is already in progress.

## CRITICAL: Resume Logic — Check Status FIRST

**Before spawning any agent**, read `docs/tasks/TASK-ID/task.md` frontmatter to get current `status`.

```
status: TODO          → start from Phase 1 (Implementation)
status: IN_PROGRESS   → resume Phase 1 (check for bug report in handoff/)
status: IN_REVIEW     → start from Phase 2 (Review)
status: IN_TESTING    → start from Phase 3 (Testing)
status: DOCUMENTING   → start from Phase 4 (Documentation)
status: DONE          → skip entirely, report already complete
```

**NEVER spawn Code Implementation Agent if status is already IN_REVIEW or later.**
**NEVER re-implement code that has already been reviewed/tested.**

## Agent Dispatch

Each phase spawns a `general-purpose` agent in isolated context with the corresponding model:

| Phase | Agent | Model |
|-------|-------|-------|
| 1 | `code-implementation.md` | `sonnet` |
| 2 | `code-review.md` | `opus` |
| 3 | `test.md` | `sonnet` |
| 4 | `documentation.md` | `haiku` |

Pass the `model` parameter when spawning each agent via Task tool. Override via PROJECT.md `agent-models` section.

### Fix Mode: Looping back to Implementation from Test Failure

When looping back to Phase 1 after test failure, **this is FIX MODE, not IMPLEMENT MODE**.
Pass the following context explicitly to the Code Implementation Agent:

```
MODE: FIX (not implement)
Bug report: docs/tasks/TASK-ID/bugs/BUG-ID.md
Handoff: docs/tasks/TASK-ID/handoff/test-to-implementation.md

CONSTRAINT: Fix ONLY the specific failures listed in the bug report.
Do NOT re-read the original spec/SRS to re-implement.
Do NOT refactor or change code unrelated to the failing tests.
Do NOT change code that was previously passing tests.
```

## Quality Gates

**Before Review**: Implementation complete, status IN_REVIEW, handoff exists, unit tests pass
**Before Testing**: Review APPROVED, status IN_TESTING, no critical security issues
**Before Documentation**: ALL tests pass (100%), status DOCUMENTING, test report exists
**Before DONE**: All docs updated, changes committed

## Loop Prevention

- **Review loop**: After 3 CHANGES_REQUESTED iterations → pause, alert user, suggest breaking task
- **Test failure loop**: After 2 failures → pause, alert user, suggest manual debugging
- **Agent failure**: Capture error, update task notes, present options (retry/manual/skip). Opencode phases: retry once, then Claude fallback, then skip (Blockers section of task.md); max 1 retry per phase (see protocol above)
- **Blocked task**: Report blocker reason, skip to next task if batch processing

## Parameters

| Parameter | Description |
|-----------|-------------|
| `TASK-ID` | Task identifier |
| `--all` | Complete all TODO tasks |
| `--parallel` | Run tasks simultaneously (max 3 by default) |

## Error Handling

| Error | Solution |
|-------|----------|
| Task not found | Verify task exists in docs/tasks/ |
| Agent timeout | Check task complexity, increase timeout, break into subtasks |
| Infinite loop | Read review/test reports, update requirements, consider manual intervention |

## Related Skills

- `/dev-task` - Implementation phase only (granular control)
- `/review-code` - Review phase only
- `/test-task` - Testing phase only
- `/update-document` - Documentation phase only
- `/jira import` - Import tasks before completion
- `/task-status` - Manual status override

---

**Skill Type**: Workflow Orchestration (Multi-Agent Automation)
