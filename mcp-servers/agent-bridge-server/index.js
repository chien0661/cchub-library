#!/usr/bin/env node
// agent-bridge: MCP stdio server giving Claude Code and opencode a shared mailbox.
// Zero dependencies. Identity comes from env AGENT_NAME (claude | opencode | ...).
// Storage: <AGENT_BRIDGE_DIR | BRIDGE_DIR | ./.agent-bridge>/messages.jsonl (append-only) + per-agent cursors + peer heartbeats.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import crypto from 'node:crypto';
import { normPath as normKey, overlap, validClaim as validClaimOf } from './claims.mjs';
import { inboxOf, snapshot } from './attach.mjs';

const BASE = (process.env.AGENT_NAME || 'unknown').toLowerCase();
const DIR = path.resolve(process.env.AGENT_BRIDGE_DIR || process.env.BRIDGE_DIR || path.join(process.cwd(), '.agent-bridge'));
const MSGS = path.join(DIR, 'messages.jsonl');
const PEERS = path.join(DIR, 'peers');
const LOCKS = path.join(DIR, 'locks.json');
// Session checkout root that claim paths are relative to (worktree top, else project root). Unset: the cwd, as before.
const ROOT = process.env.AGENT_BRIDGE_ROOT ? path.resolve(process.env.AGENT_BRIDGE_ROOT) : undefined;
const EVENTS = path.join(DIR, 'events.jsonl');
const MAX_TURNS = Math.max(1, parseInt(process.env.BRIDGE_MAX_TURNS || '100', 10) || 100);
fs.mkdirSync(PEERS, { recursive: true });
if (!fs.existsSync(MSGS)) fs.writeFileSync(MSGS, '');

const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// A pid alone is not proof: after a reboot it can belong to another program. A live bridge heartbeats every 30 s,
// so a peer whose last_seen is older than 3 minutes is dead even if its pid exists.
const STALE_MS = 3 * 60 * 1000;
const peerAlive = (p) => !!(p && p.pid && pidAlive(p.pid) && !(p.last_seen && Date.now() - Date.parse(p.last_seen) > STALE_MS));
// Sessions of the same project on OTHER machines, written by the CCHub daemon (absent without it: nothing changes).
// The daemon re-confirms the list (pushedAt) at least every minute while it is linked to the hub and empties it when the link drops;
// a list older than REMOTE_TTL_MS is ignored, so a stopped daemon or lost link cannot leave ghost peers (and no "no peer" warning).
const REMOTE = path.join(DIR, 'remote-peers.json');
const REMOTE_TTL_MS = 2 * 60 * 1000;
const readRemote = () => {
  try {
    const j = JSON.parse(fs.readFileSync(REMOTE, 'utf8'));
    const at = Date.parse(j.pushedAt) || fs.statSync(REMOTE).mtimeMs;
    if (Date.now() - at > REMOTE_TTL_MS) return [];
    return (Array.isArray(j.peers) ? j.peers : []).filter((p) => p && typeof p.name === 'string');
  } catch { return []; }
};
const readPeer = (name) => { try { return JSON.parse(fs.readFileSync(path.join(PEERS, `${name}.json`), 'utf8')); } catch { return null; } };

// Unique identity per bridge process: AGENT_NAME, then <name>-2, <name>-3 ... (or <name>-<AGENT_TAG>). A dead peer's name is reusable.
// Claims are serialized by an O_EXCL lock file; the peer file is published whole with link() (atomic, fails if it exists).
// Heartbeats only ever replace the file via rename and only while it still carries my pid, so a claim is never overwritten or truncated.
const sleepMs = (ms) => { const t = Date.now(); while (Date.now() - t < ms); };
function claimName() {
  const lf = path.join(PEERS, '.claim.lock');
  let got = false;
  for (let i = 0; i < 500 && !got; i++) {
    try { fs.writeFileSync(lf, String(process.pid), { flag: 'wx' }); got = true; }
    catch { try { if (Date.now() - fs.statSync(lf).mtimeMs > 5000) fs.unlinkSync(lf); } catch {} sleepMs(10); }
  }
  if (!got) throw new Error('could not take the identity claim lock');
  try {
    const cands = process.env.AGENT_TAG ? [`${BASE}-${process.env.AGENT_TAG}`.toLowerCase()] : [BASE];
    if (!process.env.AGENT_TAG) for (let i = 2; i < 100; i++) cands.push(`${BASE}-${i}`);
    for (const name of cands) {
      const f = path.join(PEERS, `${name}.json`);
      const tmp = path.join(PEERS, `.${name}.${process.pid}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify({ name, pid: process.pid }));
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          try { fs.linkSync(tmp, f); return name; }
          catch {
            const p = readPeer(name);
            if (p === null) { let age = 0; try { age = Date.now() - fs.statSync(f).mtimeMs; } catch { continue; } if (age < 2000) break; } // unreadable: treat as busy unless stale
            else if (peerAlive(p) && p.pid !== process.pid) break;
            try { fs.unlinkSync(f); } catch {}
          }
        }
      } finally { try { fs.unlinkSync(tmp); } catch {} }
    }
  } finally { try { fs.unlinkSync(lf); } catch {} }
  throw new Error(`no free identity for ${BASE}`);
}
const ME = claimName();
let ROLE = (process.env.AGENT_ROLE || (ME === 'claude' ? 'orchestrator' : 'worker')).toLowerCase();
let LABEL = process.env.AGENT_LABEL || '';
const isBroadcast = (to) => to === '*' || to === 'all';

function bridgeEvent(event, reason, task) {
  try { fs.appendFileSync(EVENTS, JSON.stringify({ ts: new Date().toISOString(), task: task || '', agent: ME, phase: 'peer-chat', event, reason: String(reason).slice(0, 500), artifact: '', session: '' }) + '\n'); } catch {}
}

// Wake a peer's idle TUI: PEER_URLS='{"opencode":"http://127.0.0.1:4096"}' (opencode TUI attached to that server).
let PEER_URLS = {}; try { PEER_URLS = JSON.parse(process.env.PEER_URLS || '{}'); } catch {}
async function wakePeers(to, from) {
  if (!isBroadcast(to)) return wakePeer(to, from);
  const r = []; for (const n of Object.keys(PEER_URLS)) if (n !== from) r.push(`${n}: ${await wakePeer(n, from)}`);
  return r.join('; ') || 'broadcast (no wake urls)';
}
async function wakePeer(to, from) {
  const base = PEER_URLS[to]; if (!base) return 'no wake url (peer reads on next prompt)';
  const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(5000) });
  const text = `[agent-bridge] New message from ${from}. Call read_inbox and act on it.`;
  const out = [];
  try {
    await post('/tui/show-toast', { title: 'agent-bridge', message: `New message from ${from}`, variant: 'info' });
    await post('/tui/append-prompt', { text });
    const r = await post('/tui/submit-prompt');
    out.push(r.ok ? 'peer TUI woken' : `TUI wake failed (HTTP ${r.status})`);
  } catch (e) { out.push(`TUI wake failed (${e.message})`); }
  out.push(await wakeRunSessions(base, text));
  return out.filter(Boolean).join('; ');
}
// Headless runs (scripts/opencode-run.sh) have no TUI: inject the note into each BUSY run session.
// noReply=true only adds the message; the running agent loop sees it on its next step, and a session
// that has just finished is not restarted outside the wrapper's timeout.
async function wakeRunSessions(base, text) {
  let sids = []; try { sids = fs.readdirSync(path.join(DIR, 'run-sessions')); } catch { return ''; }
  if (!sids.length) return '';
  const dir = path.dirname(DIR);
  let status = {};
  try { status = await (await fetch(`${base}/session/status?directory=${encodeURIComponent(dir)}`, { signal: AbortSignal.timeout(5000) })).json(); } catch (e) { return `run-session wake failed (${e.message})`; }
  const busy = sids.filter((s) => status[s] && status[s].type !== 'idle');
  let ok = 0;
  for (const sid of busy) {
    try {
      const r = await fetch(`${base}/session/${encodeURIComponent(sid)}/prompt_async?directory=${encodeURIComponent(dir)}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ noReply: true, parts: [{ type: 'text', text }] }), signal: AbortSignal.timeout(5000) });
      if (r.ok) ok++;
    } catch {}
  }
  return busy.length ? `run sessions notified ${ok}/${busy.length}` : '';
}

const cursorFile = () => path.join(DIR, `cursor-${ME}.json`);
const readCursor = () => { try { return JSON.parse(fs.readFileSync(cursorFile(), 'utf8')).offset || 0; } catch { return 0; } };
const writeCursor = (offset) => fs.writeFileSync(cursorFile(), JSON.stringify({ offset }));

function heartbeat() {
  const f = path.join(PEERS, `${ME}.json`);
  const now = new Date().toISOString();
  let first = now; try { first = JSON.parse(fs.readFileSync(f, 'utf8')).started || now; } catch {}
  const cur = readPeer(ME); if (cur && cur.pid && cur.pid !== process.pid && peerAlive(cur)) return; // someone else owns this name: never overwrite
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ name: ME, base: BASE, role: ROLE, label: LABEL, pid: process.pid, cwd: process.cwd(), started: first, last_seen: now }));
  fs.renameSync(tmp, f);
}
setInterval(() => { try { heartbeat(); } catch {} }, 30000).unref();

// --- file claims (locks.json) ---
function withLock(fn) {
  const lf = LOCKS + '.lock';
  let got = false;
  for (let i = 0; i < 250 && !got; i++) {
    try { fs.writeFileSync(lf, String(process.pid), { flag: 'wx' }); got = true; }
    catch { try { if (Date.now() - fs.statSync(lf).mtimeMs > 5000) fs.unlinkSync(lf); } catch {} sleepMs(20); }
  }
  if (!got) throw new Error('could not acquire the claims lock; retry');
  try { return fn(); } finally { try { fs.unlinkSync(lf); } catch {} }
}
const readClaims = () => { try { return JSON.parse(fs.readFileSync(LOCKS, 'utf8')).claims || []; } catch { return []; } };
// A claim is valid while its TTL has not passed and its owner peer is alive (dead peers' claims expire at once).
const validClaim = (c) => validClaimOf(c, ME, PEERS);
const normPath = (x) => normKey(x, process.cwd(), ROOT);
const saveClaims = (claims) => fs.writeFileSync(LOCKS, JSON.stringify({ claims }, null, 1));

function loadAll() {
  return fs.readFileSync(MSGS, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
const forMe = (m) => m.to === ME || (isBroadcast(m.to) && m.from !== ME);

function unread() {
  const all = loadAll();
  const off = readCursor();
  return { all, off, msgs: all.slice(off).filter(forMe) };
}

const fmt = (m) => `[${m.id}] ${m.ts} ${m.from} -> ${m.to}${m.task ? ` (${m.task})` : ''} <${m.type}>${m.thread ? ` thread:${m.thread}` : ''}${m.reply_to ? ` re:${m.reply_to}` : ''}${m.files && m.files.length ? ` files:${m.files.join(',')}` : ''}\n${m.body}${m.attach && m.attach.length ? `\n[attached: ${m.attach.join(', ')} — copies are in ${inboxOf(DIR, m.id)}/ (same relative paths); copy what you need into your checkout]` : ''}`;

const TOOLS = [
  {
    name: 'send_message',
    description: 'Send a message to another agent session (e.g. "claude" or "opencode", or "all"). Use for delegating work, replying with results, or asking questions. The peer sees it when it calls read_inbox/wait_for_message.',
    inputSchema: { type: 'object', required: ['to', 'body'], properties: {
      to: { type: 'string', description: 'Recipient peer name (see list_peers: claude, claude-2, opencode ...) or "*" / "all" to broadcast' },
      body: { type: 'string', description: 'Message content. Reference files/task docs by path instead of pasting large content.' },
      type: { type: 'string', enum: ['request', 'reply', 'info', 'question'], description: 'Default: info' },
      task: { type: 'string', description: 'Optional task id, e.g. TASK-001' },
      reply_to: { type: 'string', description: 'Optional id of the message being answered (the thread is inherited)' },
      thread: { type: 'string', description: 'Optional conversation id. Messages in one thread are limited to BRIDGE_MAX_TURNS (default 100); then sends are rejected and a blocked event tells the user.' },
      files: { type: 'array', items: { type: 'string' }, description: 'Files the request will touch (required for type=request inside a thread; use claim_files first)' },
      attach: { type: 'array', items: { type: 'string' }, description: 'Files or folders of this checkout to SEND with the message (e.g. a plan folder docs/tasks/TASK-005). The recipient gets a copy in its .agent-bridge/inbox/<message id>/ with the same relative paths, also on another machine of the CCHub fleet. Max 50 MB / 500 files; .git and node_modules are skipped.' },
      wake: { type: 'boolean', description: 'Wake the peer TUI so it reads the message now (default true; needs PEER_URLS)' } } },
  },
  {
    name: 'read_inbox',
    description: 'Read unread messages addressed to me. Marks them read unless peek=true.',
    inputSchema: { type: 'object', properties: { peek: { type: 'boolean' } } },
  },
  {
    name: 'wait_for_message',
    description: 'Block until a message for me arrives (max timeout_s, default 60, cap 300). Use after delegating work to receive the peer\'s reply.',
    inputSchema: { type: 'object', properties: { timeout_s: { type: 'number' } } },
  },
  {
    name: 'claim_files',
    description: 'Claim ownership of files/dirs before editing so peers do not edit the same files; also claim shared runtime things as opaque keys "resource:<name>" (resource:db, resource:port:5180, resource:preview). A resource key conflicts only with the same key or its prefix at a ":" (resource:port covers resource:port:5180), never with files. Fails (claims nothing) if another live peer owns an overlapping path or resource. Claims expire after ttl_s (default 3600) or when the owner process dies. Release with release_files.',
    inputSchema: { type: 'object', required: ['paths'], properties: { paths: { type: 'array', items: { type: 'string' }, description: 'Files/dirs (relative to the checkout root) or resource:<name> keys' }, task: { type: 'string' }, ttl_s: { type: 'number' } } },
  },
  {
    name: 'release_files',
    description: 'Release my file claims (given paths, or all when paths is omitted).',
    inputSchema: { type: 'object', properties: { paths: { type: 'array', items: { type: 'string' } } } },
  },
  {
    name: 'set_identity',
    description: 'Set my role (orchestrator | worker) and/or a short label shown in list_peers (e.g. "reviewing TASK-003").',
    inputSchema: { type: 'object', properties: { role: { type: 'string', enum: ['orchestrator', 'worker'] }, label: { type: 'string' } } },
  },
  {
    name: 'list_peers',
    description: 'List known agent sessions with role, label, alive/dead and last activity, plus active file and resource claims. Peer names are unique per process (claude, claude-2 ...).',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function callTool(name, a = {}) {
  heartbeat();
  if (name === 'send_message') {
    const to = String(a.to || '').toLowerCase();
    if (to !== '*' && !/^[a-z0-9_-]+$/.test(to)) throw new Error('invalid recipient name (allowed: a-z 0-9 _ - or *)');
    if (!to || !a.body) throw new Error('to and body are required');
    if (to === ME) throw new Error('cannot send to self');
    const type = a.type || 'info';
    const files = Array.isArray(a.files) ? a.files.map(String) : undefined;
    let thread = a.thread ? String(a.thread) : undefined;
    if (!thread && a.reply_to) { const orig = loadAll().find((x) => x.id === a.reply_to); if (orig) thread = orig.thread || orig.id; }
    if (thread) {
      if (type === 'request' && !files) throw new Error('a request inside a thread must list the files it will touch (files: [...], [] if none)');
      const turns = loadAll().filter((x) => x.thread === thread || x.id === thread).length;
      if (turns >= MAX_TURNS) {
        const marker = path.join(DIR, `thread-blocked-${thread.replace(/[^\w.-]/g, '_')}`);
        if (!fs.existsSync(marker)) { fs.writeFileSync(marker, ''); bridgeEvent('blocked', `thread limit: thread ${thread} reached ${MAX_TURNS} turns (BRIDGE_MAX_TURNS); user decision needed`, a.task); }
        throw new Error(`thread limit reached: "${thread}" has ${turns}/${MAX_TURNS} turns. Stop replying and tell the user; a human must continue (new thread id or higher BRIDGE_MAX_TURNS).`);
      }
    }
    const id = crypto.randomBytes(4).toString('hex');
    let attach, sent = '';
    if (Array.isArray(a.attach) && a.attach.length) {
      const r = snapshot(DIR, id, a.attach.map(String), process.cwd(), ROOT || process.cwd());
      attach = r.attach;
      sent = ` with ${r.files} file(s), ${Math.max(1, Math.round(r.bytes / 1024))} KB attached`;
    }
    const m = { id, ts: new Date().toISOString(), from: ME, to,
      type, task: a.task || undefined, thread, files, attach, reply_to: a.reply_to || undefined, body: String(a.body) };
    fs.appendFileSync(MSGS, JSON.stringify(m) + '\n');
    const wake = a.wake === false ? 'wake skipped' : await wakePeers(to, ME);
    const warn = type === 'request' && !files ? ' [warning: request without files list; use claim_files]' : '';
    const known = isBroadcast(to) || to === 'opencode' || readPeer(to) || readRemote().some((p) => p.name.toLowerCase() === to) ? '' : ` [warning: no peer named "${to}" registered; see list_peers]`;
    return `sent ${m.id} to ${to}${thread ? ` thread ${thread}` : ''}${sent} (${wake})${warn}${known}`;
  }
  if (name === 'claim_files') {
    const paths = (Array.isArray(a.paths) ? a.paths : []).map(normPath).filter(Boolean);
    if (!paths.length) throw new Error('paths required');
    return withLock(() => {
      const claims = readClaims().filter(validClaim);
      const conflicts = [];
      for (const p of paths) for (const c of claims) if (c.owner !== ME && overlap(p, c.path)) conflicts.push(`${p} is owned by ${c.owner}${c.task ? ` (${c.task})` : ''} via ${c.path} until ${c.expires}`);
      if (conflicts.length) { saveClaims(claims); throw new Error(`claim refused, nothing claimed:\n${conflicts.join('\n')}\nAsk the owner (send_message) or wait for release_files.`); }
      const expires = new Date(Date.now() + Math.max(10, a.ttl_s || 3600) * 1000).toISOString();
      for (const p of paths) { const i = claims.findIndex((c) => c.owner === ME && c.path === p); const c = { path: p, owner: ME, task: a.task || '', ts: new Date().toISOString(), expires }; if (i >= 0) claims[i] = c; else claims.push(c); }
      saveClaims(claims);
      return `claimed ${paths.join(', ')} until ${expires}`;
    });
  }
  if (name === 'release_files') {
    const paths = Array.isArray(a.paths) ? a.paths.map(normPath) : null;
    return withLock(() => {
      const claims = readClaims().filter(validClaim);
      const keep = claims.filter((c) => !(c.owner === ME && (!paths || paths.includes(c.path))));
      saveClaims(keep);
      return `released ${claims.length - keep.length} claim(s)`;
    });
  }
  if (name === 'set_identity') {
    if (a.role) ROLE = String(a.role).toLowerCase();
    if (a.label !== undefined) LABEL = String(a.label);
    heartbeat();
    return `identity ${ME} role=${ROLE}${LABEL ? ` label="${LABEL}"` : ''}`;
  }
  if (name === 'read_inbox') {
    const { all, msgs } = unread();
    if (!a.peek) writeCursor(all.length);
    return msgs.length ? msgs.map(fmt).join('\n\n---\n\n') : 'No unread messages.';
  }
  if (name === 'wait_for_message') {
    const deadline = Date.now() + Math.min(Math.max(a.timeout_s ?? 60, 1), 300) * 1000;
    while (Date.now() < deadline) {
      const { all, msgs } = unread();
      if (msgs.length) { writeCursor(all.length); return msgs.map(fmt).join('\n\n---\n\n'); }
      await new Promise((r) => setTimeout(r, 1000));
    }
    return 'Timed out: no new messages.';
  }
  if (name === 'list_peers') {
    const now = Date.now();
    const rows = fs.readdirSync(PEERS).filter((f) => f.endsWith('.json')).map((f) => {
      try { const p = JSON.parse(fs.readFileSync(path.join(PEERS, f), 'utf8'));
        const seen = p.last_seen ? `${Math.round((now - Date.parse(p.last_seen)) / 1000)}s ago` : 'n/a';
        return `${p.name}${p.name === ME ? ' (me)' : ''}  ${peerAlive(p) ? 'alive' : 'dead'}  role ${p.role || '-'}${p.label ? ` "${p.label}"` : ''}  last_seen ${seen}  pid ${p.pid}`; } catch { return null; }
    }).filter(Boolean);
    const local = new Set(rows.map((r) => r.split(' ')[0]));
    for (const p of readRemote()) {
      if (local.has(p.name)) continue;
      const seen = p.updatedAt && Date.parse(p.updatedAt) ? `${Math.round((now - Date.parse(p.updatedAt)) / 1000)}s ago` : 'n/a';
      rows.push(`${p.name}  (remote: ${String(p.machine || '?').slice(0, 60)})  ${String(p.status || '-').slice(0, 20)}${p.title ? ` "${String(p.title).slice(0, 80)}"` : ''}  updated ${seen}`);
    }
    const claims = readClaims().filter(validClaim).map((c) => `  claim: ${c.path} -> ${c.owner}${c.task ? ` (${c.task})` : ''}`);
    return (rows.join('\n') || 'No peers yet.') + (claims.length ? `\nFile claims:\n${claims.join('\n')}` : '');
  }
  throw new Error(`Unknown tool: ${name}`);
}

const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  let req; try { req = JSON.parse(line); } catch { return; }
  const { id, method, params } = req;
  if (id === undefined) return; // notification
  try {
    if (method === 'initialize') {
      heartbeat();
      send({ jsonrpc: '2.0', id, result: { protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} }, serverInfo: { name: 'agent-bridge', version: '1.3.3' },
        instructions: `You are agent "${ME}" (role ${ROLE}). Peers can message you via this bridge. Check read_inbox at the start of a task and when the user mentions the peer agent.` } });
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      try {
        const text = await callTool(params.name, params.arguments);
        send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
      } catch (e) {
        send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true } });
      }
    } else if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } });
  }
});
const bye = () => { try { withLock(() => saveClaims(readClaims().filter((c) => c.owner !== ME && validClaim(c)))); } catch {} try { const p = readPeer(ME); if (p && p.pid === process.pid) fs.writeFileSync(path.join(PEERS, `${ME}.json`), JSON.stringify({ ...p, pid: 0 })); } catch {} process.exit(0); };
rl.on('close', bye); process.on('SIGTERM', bye); process.on('SIGINT', bye);
