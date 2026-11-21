#!/usr/bin/env node
// Run one prompt on opencode over A2A (alternative transport to scripts/opencode-run.sh; same env, events and exit codes).
// Usage: node scripts/a2a-run.mjs <role> "<prompt>" [title]     (normally reached via scripts/a2a-run.sh or opencode-run.sh with AGENT_TRANSPORT=a2a)
// Env: AGENT_TASK AGENT_PHASE AGENT_ARTIFACT OPENCODE_RUN_TIMEOUT(1800) AGENT_STALL_SECONDS(300) A2A_URL A2A_TOKEN A2A_MODEL(provider/model)
// Exit: 0 ok | 124 timeout or stall | 125 server down/unauthorized | 126 artifact missing | 143 killed by signal | 1 task failed/canceled | 3 needs input (blocked)
// Events (.agent-bridge/events.jsonl, same contract as opencode-run.sh): started, progress (<= 1 per 20 s), done | failed | blocked.
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, streamMessage, cancelTask, getTask, parseModel, taskText, TERMINAL, INTERRUPTED, ROOT, BRIDGE_DIR, A2AError } from './lib/a2a-client.mjs';

const [role, promptArg, title] = process.argv.slice(2);
if (!role || !promptArg) { console.error('usage: a2a-run.mjs <role> "<prompt>" [title]'); process.exit(2); }

const cfg = loadConfig();
const EVENTS = process.env.AGENT_EVENTS_FILE || path.join(BRIDGE_DIR, 'events.jsonl');
const agent = process.env.AGENT_NAME || 'opencode';
const phase = process.env.AGENT_PHASE || role;
const timeoutS = parseInt(process.env.OPENCODE_RUN_TIMEOUT || '1800', 10) || 1800;
let sessionId = '';
function event(ev, reason = '', artifact = process.env.AGENT_ARTIFACT || '') {
  try {
    fs.mkdirSync(path.dirname(EVENTS), { recursive: true });
    fs.appendFileSync(EVENTS, JSON.stringify({ ts: new Date().toISOString(), task: process.env.AGENT_TASK || '', agent, phase, event: ev, reason: String(reason).slice(0, 500), artifact, session: sessionId }) + '\n');
  } catch (e) { console.error(`event write failed: ${e.message}`); }
}

// Model: A2A_MODEL override, else .opencode/roles.json[role]
let modelStr = process.env.A2A_MODEL || '';
if (!modelStr) { try { modelStr = JSON.parse(fs.readFileSync(path.join(ROOT, '.opencode/roles.json'), 'utf8'))[role] || ''; } catch {} }
const model = parseModel(modelStr);
let prompt = promptArg;
{ let AGENT_MD = path.join(ROOT, `.claude/agents/${role}.md`); if (!fs.existsSync(AGENT_MD)) AGENT_MD = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'agents', `${role}.md`); if (fs.existsSync(AGENT_MD)) prompt = `Act as the ${role} agent: first read ${AGENT_MD} and follow it. ${prompt}`; }

const ac = new AbortController();
let taskId = '', stopping = false; // stopping: set ONLY by stop(); other code paths must not use it
const start = Date.now();
let lastActivity = start, tools = 0, chars = 0, lastTool = '', lastProgress = start, text = '';

async function stop(code, why) { // cancel server-side, record, exit (never leave an orphan task)
  if (stopping) return; stopping = true;
  if (taskId) { try { await cancelTask(cfg, taskId, { signal: AbortSignal.timeout(5000) }); } catch {} }
  event('failed', why); ac.abort(); process.exit(code);
}
for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => stop(143, 'wrapper terminated by signal (A2A task canceled)'));
const totalTimer = setTimeout(() => { stop(124, `timeout after ${timeoutS}s (hang or too slow; A2A task canceled)`); }, timeoutS * 1000);
const stallTimer = setInterval(() => { if (Date.now() - lastActivity > cfg.stallSeconds * 1000) stop(124, `stalled: no A2A activity for ${cfg.stallSeconds}s (task canceled)`); }, 5000);
stallTimer.unref();

event('started', `a2a=${cfg.url} role=${role} model=${modelStr || 'default'} timeout=${timeoutS}s`);
let state = '', reason = '';
try {
  for await (const ev of streamMessage(cfg, prompt, { model, signal: ac.signal })) {
    lastActivity = Date.now();
    if (ev.taskId && !taskId) { taskId = ev.taskId; sessionId = taskId; }
    if (ev.state) { state = ev.state; if (ev.reason) reason = ev.reason; }
    if (ev.kind === 'artifact') { if (ev.tool) { tools++; lastTool = ev.tool.name; } else if (ev.text) { text += ev.text; chars += ev.text.length; } }
    if (ev.kind === 'message' && ev.text) text += ev.text;
    if (Date.now() - lastProgress > 20000 && !TERMINAL.has(state)) {
      lastProgress = Date.now(); event('progress', `tools=${tools} chars=${chars}${lastTool ? ` last=${lastTool}` : ''} elapsed=${Math.round((Date.now() - start) / 1000)}s`);
    }
    if (TERMINAL.has(state) || INTERRUPTED.has(state)) break;
  }
} catch (e) {
  if (stopping) await new Promise(() => {}); // stop() is mid-cancel and will write the event and exit
  if (e instanceof A2AError && (e.kind === 'down' || e.kind === 'auth')) { event('failed', e.message); console.error(e.message); process.exit(125); }
  if (!taskId) { event('failed', e.message); console.error(e.message); process.exit(1); }
  // stream broke after the task started: ask the server for the final state once (timers stay armed, so this is bounded)
  try { const t = await getTask(cfg, taskId, { signal: AbortSignal.timeout(10000) }); state = t.status?.state || ''; reason = ''; if (!text) text = taskText(t); }
  catch { event('failed', `A2A connection lost (${e.message})`); process.exit(125); }
}
if (stopping) await new Promise(() => {}); // stop() in progress: let it finish
if (taskId && !TERMINAL.has(state) && !INTERRUPTED.has(state)) { // stream closed early (proxy, wrapper restart): ask once for the real state
  try { const t = await getTask(cfg, taskId, { signal: AbortSignal.timeout(10000) }); state = t.status?.state || state; if (!text) text = taskText(t); } catch {}
}
clearTimeout(totalTimer); clearInterval(stallTimer);
const elapsed = Math.round((Date.now() - start) / 1000);

if (state === 'TASK_STATE_COMPLETED') {
  const a = process.env.AGENT_ARTIFACT;
  if (a) { const f = path.isAbsolute(a) ? a : path.join(ROOT, a); let ok = false; try { const s = fs.statSync(f); ok = s.size > 0 && s.mtimeMs >= start - 1000; } catch {} if (!ok) { event('failed', `artifact missing or not updated: ${a}`); process.exit(126); } }
  if (text) process.stdout.write(text.endsWith('\n') ? text : text + '\n');
  event('done', `completed in ${elapsed}s`); process.exit(0);
}
if (INTERRUPTED.has(state)) { try { await cancelTask(cfg, taskId, { signal: AbortSignal.timeout(5000) }); } catch {} event('blocked', `${state.replace('TASK_STATE_', '').toLowerCase()}: ${reason || 'agent needs input'} (task canceled; decide, then rerun)`); process.exit(3); }
if (state === 'TASK_STATE_CANCELED') { event('failed', 'A2A task canceled by the server'); process.exit(1); }
if (state === 'TASK_STATE_FAILED' || state === 'TASK_STATE_REJECTED') { event('failed', `${state.replace('TASK_STATE_', '').toLowerCase()}: ${reason || 'no reason given'}`); console.error(reason); process.exit(1); }
if (taskId) { try { await cancelTask(cfg, taskId, { signal: AbortSignal.timeout(5000) }); } catch {} } // never leave it running on the shared workspace
event('failed', `stream ended without a final state (last state: ${state || 'none'})`); process.exit(1);
