#!/usr/bin/env node
// cchub: bound network calls so an unreachable worker can't stall Claude
{ const f = globalThis.fetch; if (f) globalThis.fetch = (u, o = {}) => f(u, { signal: AbortSignal.timeout(Number(process.env.CCHUB_HOOK_FETCH_TIMEOUT || 1500)), ...o }); }
// UserPromptSubmit hook: tell Claude about unread bridge messages and unread failed/blocked agent events.
const fs = require('fs'), path = require('path');
const dir = process.env.AGENT_BRIDGE_DIR ? path.resolve(process.env.AGENT_BRIDGE_DIR) : path.join(process.cwd(), '.agent-bridge');
const out = [];
try {
  const msgs = fs.readFileSync(path.join(dir, 'messages.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  let off = 0; try { off = JSON.parse(fs.readFileSync(path.join(dir, 'cursor-claude.json'), 'utf8')).offset || 0; } catch {}
  const n = msgs.slice(off).filter((m) => m.to === 'claude' || ((m.to === 'all' || m.to === '*') && m.from !== 'claude')).length;
  if (n) out.push(`[agent-bridge] ${n} unread message(s) from opencode - call read_inbox (agent-bridge MCP).`);
} catch {}
try {
  // events.jsonl: contract {ts,task,agent,phase,event,reason,artifact}; cursor = number of lines already announced.
  const cf = path.join(dir, 'cursor-events-claude.json');
  const lines = fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').split('\n').filter(Boolean);
  let off = 0, prevSize = 0; try { const c = JSON.parse(fs.readFileSync(cf, 'utf8')); off = c.offset || 0; prevSize = c.size || 0; } catch {}
  const size = fs.statSync(path.join(dir, 'events.jsonl')).size;
  if (off > lines.length || size < prevSize) off = 0; // file rotated or truncated
  const seen = new Set(), bad = [];
  for (const l of lines.slice(off)) {
    try {
      const e = JSON.parse(l);
      if (e.event !== 'failed' && e.event !== 'blocked') continue;
      const k = `${e.event}|${e.task}|${e.reason}`; if (seen.has(k)) continue; seen.add(k); bad.push(e);
    } catch {}
  }
  if (bad.length) {
    out.push(`[agent-events] ${bad.length} unread failed/blocked event(s):`);
    for (const e of bad.slice(-5)) out.push(`  - ${e.event.toUpperCase()} ${e.task || '-'} ${e.phase || ''} (${e.agent}): ${e.reason}${e.artifact ? ' [artifact: ' + e.artifact + ']' : ''}`);
    out.push('  Follow the failure path in /opencode (retry once -> Claude fallback -> skip, record in task.md Blockers).');
  }
  fs.writeFileSync(cf, JSON.stringify({ offset: lines.length, size }));
} catch {}
if (out.length) console.log(out.join('\n'));
