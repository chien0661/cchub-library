#!/usr/bin/env node
// a2a-bridge: MCP stdio server that lets Claude Code call an A2A agent (opencode through opencode-a2a, or any A2A 1.0 server).
// Zero dependencies; shares scripts/lib/a2a-client.mjs with scripts/a2a-run.mjs. Optional: disabled by default in .mcp.json.example.
// Env: A2A_URL (default http://127.0.0.1:8000), A2A_TOKEN or .agent-bridge/a2a/token, AGENT_BRIDGE_DIR.
// Use it for short, interactive questions to the peer. For long phases with events, timeout and artifact checks use scripts/a2a-run.sh.
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, getCard, getTask, cancelTask, streamMessage, parseModel, taskText, TERMINAL, INTERRUPTED, BRIDGE_DIR } from '../../scripts/lib/a2a-client.mjs';

const cfg = () => loadConfig();
const EVENTS = path.join(BRIDGE_DIR, 'events.jsonl');
const ev = (event, reason, task) => { try { fs.mkdirSync(BRIDGE_DIR, { recursive: true }); fs.appendFileSync(EVENTS, JSON.stringify({ ts: new Date().toISOString(), task: task || '', agent: 'a2a-bridge', phase: 'peer-chat', event, reason: String(reason).slice(0, 500), artifact: '', session: '' }) + '\n'); } catch {} };

const TOOLS = [
  { name: 'a2a_card', description: 'Fetch the Agent Card of the A2A peer (name, version, skills, transports). Use it to check the peer is up.', inputSchema: { type: 'object', properties: {} } },
  { name: 'a2a_send', description: 'Send one message to the A2A peer and wait for the final answer (streaming under the hood). Returns task id, final state and text. The peer shares this workspace: say explicitly when it must NOT edit files. Max wait timeout_s (default 300, cap 900). On timeout the task is canceled.',
    inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' }, model: { type: 'string', description: 'provider/model, e.g. opencode/deepseek-v4.1-flash-free' }, timeout_s: { type: 'number' }, task: { type: 'string', description: 'TASK-ID for the events log' } } } },
  { name: 'a2a_get', description: 'Get the current state (and text so far) of an A2A task by id.', inputSchema: { type: 'object', required: ['task_id'], properties: { task_id: { type: 'string' } } } },
  { name: 'a2a_cancel', description: 'Cancel a running A2A task by id. Note: some servers report FAILED on a later a2a_get after a cancel; trust the cancel response.', inputSchema: { type: 'object', required: ['task_id'], properties: { task_id: { type: 'string' } } } },
];

async function callTool(name, a = {}) {
  const c = cfg();
  if (name === 'a2a_card') {
    const card = await getCard(c);
    return JSON.stringify({ name: card.name, version: card.version, interfaces: (card.supportedInterfaces || []).map((i) => `${i.protocolBinding} ${i.protocolVersion} ${i.url}`), streaming: card.capabilities?.streaming, skills: (card.skills || []).map((s) => s.id || s.name) }, null, 2);
  }
  if (name === 'a2a_get') { const t = await getTask(c, String(a.task_id)); return `state=${t.status?.state}\n${taskText(t)}`; }
  if (name === 'a2a_cancel') { const t = await cancelTask(c, String(a.task_id)); return `state=${t.status?.state}`; }
  if (name === 'a2a_send') {
    if (!a.text) throw new Error('text is required');
    const tmo = Math.min(Math.max(a.timeout_s ?? 300, 5), 900);
    const ac = new AbortController(); let taskId = '', state = '', reason = '', text = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ac.abort(); }, tmo * 1000);
    ev('started', `a2a_send model=${a.model || 'default'} timeout=${tmo}s`, a.task); // metadata only: never log prompt text (may hold secrets)
    try {
      for await (const e of streamMessage(c, String(a.text), { model: parseModel(a.model || ''), signal: ac.signal })) {
        if (e.taskId && !taskId) taskId = e.taskId;
        if (e.state) { state = e.state; if (e.reason) reason = e.reason; }
        if (e.kind === 'artifact' && e.text && !e.tool) text += e.text;
        if (e.kind === 'message' && e.text) text += e.text;
        if (TERMINAL.has(state) || INTERRUPTED.has(state)) break;
      }
    } catch (e) {
      if (taskId) { try { await cancelTask(c, taskId, { signal: AbortSignal.timeout(5000) }); } catch {} }
      const msg = timedOut ? `timeout after ${tmo}s (task ${taskId || '-'} canceled)` : e.message;
      ev('failed', msg, a.task); throw new Error(msg);
    } finally { clearTimeout(timer); }
    // stream closed without a final state (proxy, wrapper restart): ask once, and never leave the peer running unattended
    if (taskId && !TERMINAL.has(state) && !INTERRUPTED.has(state)) {
      try { const t = await getTask(c, taskId, { signal: AbortSignal.timeout(10000) }); state = t.status?.state || state; if (!text) text = taskText(t); } catch {}
      if (!TERMINAL.has(state) && !INTERRUPTED.has(state)) {
        try { await cancelTask(c, taskId, { signal: AbortSignal.timeout(5000) }); } catch {}
        ev('failed', `stream ended in state ${state || 'none'}; task canceled`, a.task); throw new Error(`stream ended without a final state (${state || 'none'}); task ${taskId} canceled`);
      }
    }
    if (!taskId) throw new Error('A2A server returned no task');
    if (INTERRUPTED.has(state) && taskId) { try { await cancelTask(c, taskId, { signal: AbortSignal.timeout(5000) }); } catch {} ev('blocked', `${state}: ${reason}`, a.task); }
    else ev(state === 'TASK_STATE_COMPLETED' ? 'done' : 'failed', `${state} ${reason}`, a.task);
    return `task=${taskId}\nstate=${state}${reason ? `\nreason=${reason}` : ''}\n\n${text}`;
  }
  throw new Error(`Unknown tool: ${name}`);
}

const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  let req; try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (id === undefined) return;
  try {
    if (method === 'initialize') send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'a2a-bridge', version: '1.0.0' },
      instructions: 'Calls an A2A agent (opencode). Use a2a_send for a question or a small delegated job; the peer shares the workspace files. Long phases: scripts/a2a-run.sh.' } });
    else if (method === 'tools/list') send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    else if (method === 'tools/call') {
      try { send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: await callTool(params.name, params.arguments) }] } }); }
      catch (e) { send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true } }); }
    } else if (method === 'ping') send({ jsonrpc: '2.0', id, result: {} });
    else send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  } catch (e) { send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } }); }
});
rl.on('close', () => process.exit(0));
