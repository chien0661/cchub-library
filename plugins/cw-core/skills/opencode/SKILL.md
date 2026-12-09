---
name: opencode
description: "Work with an opencode peer session: status, delegate a task phase, read its inbox. Use when the user mentions opencode or asks to delegate work to it."
---

# /opencode - Collaborate with the opencode session

## Usage

```bash
/opencode                             # no argument: ${CLAUDE_PLUGIN_ROOT}/scripts/opencode-status.sh + server + inbox, then next actions
/opencode peers                       # who is alive, claims; start bridge-listen; talk to peers
/opencode setup                       # generate opencode.json from .mcp.json + PROJECT.md
/opencode delegate TASK-001 "<what>"  # run a phase on opencode (background, timeout, events), verify from files
/opencode inbox                       # read messages from opencode
```

## Orchestration (hybrid is the default)

Claude Code is always the orchestrator. `AGENT_MODE=hybrid|claude` (resolved by `${CLAUDE_PLUGIN_ROOT}/scripts/agent-mode.sh`: env, then `.env`, default `hybrid`): `hybrid` runs delegated phases (implementation, testing) on opencode and keeps review/docs on Claude; `claude` uses Claude agents only. Per-role override: `AGENT_EXECUTOR_<ROLE>=opencode|claude`. opencode-led mode (opening `opencode` yourself, primary agent `manager`) still works for manual use but is not the main path.

**`/opencode` with no argument**: run `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-status.sh` (latest state per task/phase: running/done/failed/blocked/STALLED, elapsed, silent-for, last activity), `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-server.sh status`, and check `read_inbox`; then offer next actions (start server, start watcher, delegate, retry failed phase, start bridge-listen). `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-status.sh 3` limits it to TASK-003.

Plumbing (`${CLAUDE_PLUGIN_ROOT}/scripts/opencode-status.sh`, `${CLAUDE_PLUGIN_ROOT}/scripts/agent-mode.sh`, `${CLAUDE_PLUGIN_ROOT}/scripts/bridge-listen.sh`, `${CLAUDE_PLUGIN_ROOT}/scripts/bridge-log.sh` also exist): `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-server.sh start|stop|restart|status` (status exit 2 = dead, writes a `failed` event),
`${CLAUDE_PLUGIN_ROOT}/scripts/opencode-run.sh <role> "<prompt>" [title]` (timeout, events, artifact check; env `AGENT_TASK`, `AGENT_PHASE`, `AGENT_ARTIFACT`, `OPENCODE_RUN_TIMEOUT`),
`${CLAUDE_PLUGIN_ROOT}/scripts/opencode-watch.sh` (SSE watcher for `Monitor`). Prompts must point to `docs/tasks/ID/...` files; the opencode agent writes its handoff there, Claude reads it and updates status.

**Standard wake-up setup** (do this when delegating): (1) `Monitor` on `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-watch.sh`; (2) run `opencode-run.sh` with `run_in_background`; (3) on notice, verify the artifact file, not the claim. Failure path: retry once -> Claude fallback -> skip and record in task.md Blockers; max 1 retry per phase, max 3 review loops. Full contract: `@@CCHUB_LIBRARY@@/shared/docs/guide/reference/opencode-integration.md`.
After editing PROJECT.md/.mcp.json: `sync` then `opencode-server.sh restart` (only when no phase is running).

## Behavior

Both CLIs share the `agent-bridge` MCP server (identity: `claude` / `opencode`) and the same
`.claude/skills`, `CLAUDE.md`, `PROJECT.md`, `docs/tasks/` structure. Start opencode in the workspace root
in a second terminal (`opencode`).

**setup**: run `node ${CLAUDE_PLUGIN_ROOT}/scripts/sync-opencode.js` (re-run after editing `.mcp.json`/`PROJECT.md`).

**delegate** (reliable path, same as `/complete-task`): 1) `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-server.sh status` (start if needed). 2) `Monitor` on `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-watch.sh` (once per session, only after step 1 confirmed the server is up; otherwise the watcher exits with `server-down`). 3) Run `AGENT_TASK=TASK-ID AGENT_PHASE=<role> AGENT_ARTIFACT=docs/tasks/ID/handoff/<file> OPENCODE_RUN_TIMEOUT=1800 ${CLAUDE_PLUGIN_ROOT}/scripts/opencode-run.sh <role> "<prompt pointing at docs/tasks/ID files>"` with `run_in_background`; the completion notice wakes you. 4) Check progress any time with `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-status.sh ID`. 5) Verify the artifact file, not the claim; on `blocked: question …` / `blocked: permission …` answer it in place (see **Answering a waiting agent** below, never abort + rerun for this); on `failed`/`STALLED` follow the failure path (retry once, Claude fallback, record in task.md Blockers). Use `send_message` only to chat with an already open opencode TUI session, never as the delegation mechanism.

**peers** (several Claude sessions and opencode as equals): 1) `list_peers` to see your own name (`claude`, `claude-2` ...), roles, labels, claims. 2) Start `Monitor` (persistent) on `${CLAUDE_PLUGIN_ROOT}/scripts/bridge-listen.sh <your-name>`; each line is a new message for you, answer with `read_inbox`. 3) Talk: `send_message(to=<name>|"*", thread=<id>, type, body)`; keep one `thread` per topic, max `BRIDGE_MAX_TURNS` (6) messages, and when the server answers `thread limit reached` stop and tell the user. Reports go to the orchestrator `claude` by default. 4) Before editing shared files: `claim_files(paths, task)`; a refusal names the owner, ask them or wait; `release_files` when done (claims of dead peers expire by themselves). A `request` in a thread must list `files`. 5) The user can follow along with `${CLAUDE_PLUGIN_ROOT}/scripts/bridge-log.sh -f [--thread ID]`.

**inbox**: `read_inbox`, summarize, and reply with `send_message(reply_to=<id>)` if needed.

Rules: the task file `docs/tasks/ID/task.md` stays the single source of truth for status; only one agent
edits a given file at a time (state who owns it in the message).

## Answering a waiting agent

An opencode agent (or one of its subagents) that calls its `question` tool or needs a permission **waits for an answer**. The watcher prints it at once, with the request id:
`[opencode] blocked: question que_… needs an answer: <question> [options: A | B] -> ${CLAUDE_PLUGIN_ROOT}/scripts/opencode-answer.sh question que_… "<label>"`

1. Read the question and options (`${CLAUDE_PLUGIN_ROOT}/scripts/opencode-answer.sh list` shows every pending request as JSON).
2. Decide who answers:
   - **Within the authority the user already gave** for this run (the task's decisions, the prompt's constraints, an obvious technical choice that only touches test code or the agent's own uncommitted work) → answer yourself and tell the user in one line what you answered.
   - **A business rule, data change on a shared DB, migration, scope change, or anything a project rule says needs the user** (e.g. the CLAUDE.md database error protocol) → `AskUserQuestion` with the agent's question and options, then relay the answer.
3. Relay: `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-answer.sh question <id> "<label>"` (exact option label, or free text; one argument per question; multi-select `"A||B"`), `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-answer.sh reject <id> "<why>"`, or `${CLAUDE_PLUGIN_ROOT}/scripts/opencode-answer.sh permission <id> once|always|reject`. The session continues where it stopped; every answer is logged as an `answered` event.
4. Only if the answer cannot be delivered (server down, request gone) fall back to abort + rerun with the decision written into the prompt.

Subagent (task tool) sessions are adopted by the watcher, so their questions and activity count for the parent run (no false `stalled` while a subagent works). The watcher `Monitor` expires after 30 min: re-arm it at every expiry while a run is active, or questions asked in the gap are only seen through the `agent-events` prompt hook.
