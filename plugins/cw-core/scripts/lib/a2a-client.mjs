// Minimal A2A 1.0 client (JSON-RPC over HTTP + SSE). Zero dependencies, Node >= 18 (fetch).
// Used by scripts/a2a-run.mjs and mcp-servers/a2a-bridge-server. Tested against opencode-a2a 1.4.0.
//
// Config (env): A2A_URL (default http://127.0.0.1:${A2A_PORT||8000}), A2A_TOKEN or <bridge dir>/a2a/token (never read from .env).
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(process.env.AGENT_EVENTS_ROOT || (process.env.CLAUDE_PROJECT_DIR || process.cwd()));
export const BRIDGE_DIR = path.resolve(process.env.AGENT_BRIDGE_DIR || path.join(ROOT, '.agent-bridge'));
export const TERMINAL = new Set(['TASK_STATE_COMPLETED', 'TASK_STATE_FAILED', 'TASK_STATE_CANCELED', 'TASK_STATE_REJECTED']);
export const INTERRUPTED = new Set(['TASK_STATE_INPUT_REQUIRED', 'TASK_STATE_AUTH_REQUIRED']);
const MODEL_EXT = 'urn:opencode-a2a:extension:model-selection:v1';

// Only these non-secret keys may come from .env (same rule as load_agent_env in scripts/lib/agent-events.sh).
export function readEnvKeys(keys, file = path.join(ROOT, '.env')) {
  const out = {};
  let txt = ''; try { txt = fs.readFileSync(file, 'utf8'); } catch { return out; }
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^(?:export\s+)?([A-Z0-9_]+)=(.*)$/); if (!m || !keys.includes(m[1])) continue;
    let v = m[2].replace(/\s+#.*$/, '').trim().replace(/^["']|["']$/g, '');
    if (/^[A-Za-z0-9_.:\/-]+$/.test(v)) out[m[1]] = v;
  }
  return out;
}

export function loadConfig(env = process.env) {
  const fromFile = readEnvKeys(['A2A_URL', 'A2A_PORT', 'AGENT_STALL_SECONDS', 'AGENT_TRANSPORT']);
  const get = (k) => env[k] ?? fromFile[k];
  const port = get('A2A_PORT') || '8000';
  const url = (get('A2A_URL') || `http://127.0.0.1:${port}`).replace(/\/+$/, '');
  let token = env.A2A_TOKEN || '';
  if (!token) { try { token = fs.readFileSync(path.join(BRIDGE_DIR, 'a2a', 'token'), 'utf8').trim(); } catch {} }
  return { url, token, external: Boolean(get('A2A_URL')), stallSeconds: parseInt(get('AGENT_STALL_SECONDS') || '300', 10) || 300 };
}

export class A2AError extends Error {
  constructor(message, { kind = 'error', status, code } = {}) { super(message); this.kind = kind; this.status = status; this.code = code; }
}

function headers(cfg, extra = {}) {
  return { 'content-type': 'application/json', ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}), ...extra };
}

async function post(cfg, body, { signal, accept, extensions } = {}) {
  let res;
  try {
    res = await fetch(`${cfg.url}/`, { method: 'POST', signal, body: JSON.stringify(body),
      headers: headers(cfg, { ...(accept ? { accept } : {}), ...(extensions?.length ? { 'a2a-extensions': extensions.join(',') } : {}) }) });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new A2AError(`A2A server unreachable at ${cfg.url}: ${e.cause?.code || e.message}`, { kind: 'down' });
  }
  if (res.status === 401 || res.status === 403) throw new A2AError(`A2A server rejected the token (HTTP ${res.status})`, { kind: 'auth', status: res.status });
  return res;
}

let rid = 0;
export async function rpc(cfg, method, params, opts = {}) {
  const res = await post(cfg, { jsonrpc: '2.0', id: ++rid, method, params }, opts);
  const j = await res.json().catch(() => { throw new A2AError(`bad JSON from A2A server (HTTP ${res.status})`, { status: res.status }); });
  if (j.error) throw new A2AError(`${method}: ${j.error.message} (code ${j.error.code})`, { code: j.error.code });
  return j.result;
}

export async function getCard(cfg, signal) {
  let res;
  try { res = await fetch(`${cfg.url}/.well-known/agent-card.json`, { signal, headers: headers(cfg) }); }
  catch (e) { throw new A2AError(`A2A server unreachable at ${cfg.url}: ${e.cause?.code || e.message}`, { kind: 'down' }); }
  if (!res.ok) throw new A2AError(`agent card HTTP ${res.status}`, { status: res.status });
  return res.json();
}
export const getTask = (cfg, id, opts) => rpc(cfg, 'GetTask', { id }, opts);
export const cancelTask = (cfg, id, opts) => rpc(cfg, 'CancelTask', { id }, opts);

let mid = 0;
export function buildMessage(text, { model, taskId, contextId } = {}) {
  const message = { messageId: `m-${Date.now()}-${++mid}`, role: 'ROLE_USER', parts: [{ text }] };
  if (taskId) message.taskId = taskId;
  if (contextId) message.contextId = contextId;
  let extensions = [];
  if (model) { message.metadata = { shared: { model } }; extensions = [MODEL_EXT]; }
  return { message, extensions };
}

// "provider/model" -> {providerID, modelID} (split at the first slash)
export function parseModel(s) {
  if (!s) return undefined; const i = s.indexOf('/');
  return i > 0 ? { providerID: s.slice(0, i), modelID: s.slice(i + 1) } : undefined;
}

const partText = (parts = []) => parts.map((p) => p.text || '').join('');

// Normalise one SSE payload (result object) -> {kind, taskId, contextId, state, text, tool, reason}
export function normalize(result) {
  if (!result) return null;
  if (result.task) { const t = result.task; return { kind: 'task', taskId: t.id, contextId: t.contextId, state: t.status?.state, reason: partText(t.status?.message?.parts) }; }
  if (result.statusUpdate) { const u = result.statusUpdate; return { kind: 'status', taskId: u.taskId, contextId: u.contextId, state: u.status?.state, reason: partText(u.status?.message?.parts) }; }
  if (result.artifactUpdate) {
    const u = result.artifactUpdate, parts = u.artifact?.parts || [], tool = parts.find((p) => p.data?.tool)?.data;
    return { kind: 'artifact', taskId: u.taskId, contextId: u.contextId, text: partText(parts), tool: tool ? { name: tool.tool, status: tool.status } : undefined };
  }
  if (result.message) return { kind: 'message', taskId: result.message.taskId, contextId: result.message.contextId, text: partText(result.message.parts) };
  return null;
}

// Incremental SSE parser: feed chunks, get complete data payloads.
export function sseParser(onData) {
  let buf = '';
  return (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
      if (data) onData(data);
    }
  };
}

// Async generator of normalised events for SendStreamingMessage. Throws A2AError(kind: down|auth|error) or AbortError.
export async function* streamMessage(cfg, text, { model, taskId, contextId, signal } = {}) {
  const { message, extensions } = buildMessage(text, { model, taskId, contextId });
  const res = await post(cfg, { jsonrpc: '2.0', id: ++rid, method: 'SendStreamingMessage', params: { message } }, { signal, accept: 'text/event-stream', extensions });
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/event-stream')) { // JSON-RPC error (extension negotiation, validation ...) or non-streaming reply
    const j = await res.json().catch(() => ({}));
    if (j.error) throw new A2AError(`SendStreamingMessage: ${j.error.message} (code ${j.error.code})`, { code: j.error.code });
    const n = normalize(j.result); if (n) yield n; return;
  }
  const queue = []; let wake = null; let done = false; let err = null;
  const parse = sseParser((d) => { try { const j = JSON.parse(d); if (j.error) err = new A2AError(`${j.error.message} (code ${j.error.code})`, { code: j.error.code }); else { const n = normalize(j.result); if (n) queue.push(n); } } catch {} wake?.(); });
  const dec = new TextDecoder();
  (async () => { try { for await (const c of res.body) parse(dec.decode(c, { stream: true })); } catch (e) { err = e; } finally { done = true; wake?.(); } })();
  while (true) {
    if (queue.length) { yield queue.shift(); continue; }
    if (err) throw err;
    if (done) return;
    await new Promise((r) => { wake = r; }); wake = null;
  }
}

export const taskText = (t) => (t?.artifacts || []).flatMap((a) => a.parts || []).map((p) => p.text || '').join('');
