#!/usr/bin/env node
/**
 * sync-opencode.js - generate opencode config from the shared Claude Code sources.
 *
 * Sources of truth (edit these, never the generated files):
 *   .mcp.json (fallback .mcp.json.example)  -> MCP servers
 *   CLAUDE.md, PROJECT.md                   -> instructions
 *   .claude/skills/*                        -> skills (opencode reads .claude/skills natively)
 *
 * Generated: opencode.json, AGENTS.md (only if missing)
 * Usage: node scripts/sync-opencode.js [--check]
 */
const fs = require('fs');
const path = require('path');

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const p = (f) => path.join(root, f);
const srcMcp = fs.existsSync(p('.mcp.json')) ? '.mcp.json' : '.mcp.json.example';
const mcp = JSON.parse(fs.readFileSync(p(srcMcp), 'utf8')).mcpServers || {};

const envRef = (v) => (typeof v === 'string' ? v.replace(/\$\{(\w+)\}/g, '{env:$1}') : v);

// --- PROJECT.md `opencode:` section (yaml block) ---
let oc = {};
try {
  const md = fs.readFileSync(p('PROJECT.md'), 'utf8');
  const m = md.match(/## opencode Integration\s*```ya?ml\n([\s\S]*?)```/);
  if (m) oc = require('yaml').parse(m[1]).opencode || {};
} catch (e) { console.warn('PROJECT.md opencode section not parsed:', e.message); }
const models = oc['agent-models'] || {};

// Source repos (PROJECT.md first yaml block `source-repos`) live outside the workspace: grant read/write.
const extDirs = {};
try {
  const md = fs.readFileSync(p('PROJECT.md'), 'utf8');
  const m = md.match(/```ya?ml\n([\s\S]*?)```/);
  const repos = (m && (require('yaml').parse(m[1]) || {})['source-repos']) || {};
  for (const r of Object.values(repos)) if (r && r.path) extDirs[path.resolve(r.path) + '/**'] = 'allow';
for (const f of oc['extra-read-paths'] || []) extDirs[path.resolve(f.replace(/^~/, require('os').homedir()))] = 'allow';
} catch (e) { console.warn('source-repos not parsed:', e.message); }

// bypass-permissions: true -> never prompt (headless server cannot answer): any external dir is allowed.
// Still hard-denied: sudo, rm -rf; git push is 'deny' (Claude pushes itself after verification; an 'ask' would stall a headless run). Any other 'ask' is reported as a blocked event by scripts/opencode-watch.sh and the generated plugin.
if (oc['bypass-permissions']) extDirs['*'] = 'allow';

const out = {
  $schema: 'https://opencode.ai/config.json',
  ...(oc['default-model'] ? { model: oc['default-model'] } : {}),
  ...(oc['small-model'] ? { small_model: oc['small-model'] } : {}),
  // Headless server (Claude-orchestrated mode) cannot answer prompts: allow, keep destructive ops gated.
  permission: { ...(Object.keys(extDirs).length ? { external_directory: extDirs } : {}), edit: 'allow', webfetch: 'allow', bash: { '*': 'allow', 'rm -rf *': 'deny', 'sudo *': 'deny', 'git push': 'deny', 'git push *': 'deny', 'git * push': 'deny', 'git * push *': 'deny' } },
  instructions: ['CLAUDE.md', 'PROJECT.md'].filter((f) => fs.existsSync(p(f))),
  mcp: {},
};

for (const [name, s] of Object.entries(mcp)) {
  if (s.claudeOnly) continue; // e.g. a2a-bridge: opencode is the A2A server, it must not call itself
  const enabled = !s.disabled;
  if (s.url) {
    out.mcp[name] = { type: 'remote', url: s.url, enabled, ...(s.headers ? { headers: s.headers } : {}) };
  } else {
    const env = Object.fromEntries(Object.entries(s.env || {}).map(([k, v]) => [k, envRef(v)]));
    if (name === 'agent-bridge') env.AGENT_NAME = 'opencode'; // opencode's identity on the bridge
    out.mcp[name] = { type: 'local', command: [s.command, ...(s.args || [])], enabled, ...(Object.keys(env).length ? { environment: env } : {}) };
  }
}

// --- agents (.claude/agents -> .opencode/agent) and commands (.claude/skills -> .opencode/command) ---
const CHECK = process.argv.includes('--check'); // --check must not write anything
const write = (f, c) => { if (CHECK) return; fs.mkdirSync(path.dirname(p(f)), { recursive: true }); fs.writeFileSync(p(f), c); };
const AGENTS = fs.existsSync(path.join(root, '.claude/agents')) ? path.join(root, '.claude/agents') : path.join(PLUGIN_ROOT, 'agents');
const firstLine = (t) => (t.split('\n').find((l) => l.startsWith('#')) || '').replace(/^#+\s*/, '').trim();
let nAgents = 0, nCmds = 0;
if (fs.existsSync(AGENTS)) {
  for (const f of fs.readdirSync(AGENTS).filter((x) => x.endsWith('.md') && x !== 'README.md')) {
    const name = f.replace(/\.md$/, '');
    const body = fs.readFileSync(path.join(AGENTS, f), 'utf8');
    const mode = name === 'manager' ? 'primary' : 'subagent';
    const model = models[name] || oc['default-model'];
    write(`.opencode/agent/${name}.md`, `---\ndescription: ${firstLine(body).replace(/:/g, ' -')}\nmode: ${mode}\n${model ? `model: ${model}\n` : ''}---\n\nGENERATED from .claude/agents/${f} by scripts/sync-opencode.js - edit the source.\nRead CLAUDE.md and PROJECT.md first. Where the text says "Task tool / spawn agent", use opencode subagents (@${Object.keys(models).filter((k) => k !== 'manager').join(', @')}).\n\n${body}`);
    nAgents++;
  }
}
const SK = path.join(PLUGIN_ROOT, 'skills');
if (fs.existsSync(SK)) {
  for (const d of fs.readdirSync(SK)) {
    const sf = path.join(SK, d, 'SKILL.md');
    if (!fs.existsSync(sf)) continue;
    write(`.opencode/command/${d}.md`, `---\ndescription: ${firstLine(fs.readFileSync(sf, 'utf8')).replace(/:/g, ' -')}\n---\n\nRead and follow the skill at ${path.join(SK, d, "SKILL.md")} exactly (workspace root is the cwd). Where it says to spawn an agent with the Task tool, delegate to the matching opencode subagent. Arguments: $ARGUMENTS\n`);
    nCmds++;
  }
}

// Plugin (option C): event hook -> .agent-bridge/events.jsonl (covers TUI-led mode where no wrapper/watcher runs).
write('.opencode/plugin/bridge-events.js', `// GENERATED by scripts/sync-opencode.js - do not edit.
// Writes failed/blocked/progress events (contract: docs/guide/reference/opencode-integration.md) for session.error, permission.asked, session.idle.
import fs from 'node:fs';
import path from 'node:path';
export const BridgeEvents = async ({ directory }) => {
  const dir = process.env.AGENT_BRIDGE_DIR || path.join(directory || process.cwd(), '.agent-bridge');
  const file = path.join(dir, 'events.jsonl');
  // The server process does not know the task; the run wrapper records <sessionID> -> {task,phase} in run-sessions/.
  const meta = (sid) => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'run-sessions', String(sid)), 'utf8')); } catch { return {}; } };
  const emit = (event, reason, sid) => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const m = sid ? meta(sid) : {};
      fs.appendFileSync(file, JSON.stringify({ ts: new Date().toISOString(), task: m.task || '', agent: 'opencode-plugin', phase: m.phase || '', event, reason: String(reason).slice(0, 500), artifact: '', session: sid || '' }) + '\\n');
    } catch {}
  };
  return {
    event: async ({ event }) => {
      const t = event && event.type, pr = (event && event.properties) || {}, sid = pr.sessionID;
      if (t === 'session.error') emit('failed', 'session error: ' + ((pr.error && pr.error.data && pr.error.data.message) || (pr.error && pr.error.name) || 'unknown'), sid);
      else if (t === 'permission.asked') emit('blocked', 'permission ' + (pr.permission || '?') + ' needs an answer: ' + ((pr.metadata && pr.metadata.command) || (pr.patterns || []).join(' ')), sid);
      else if (t === 'session.idle') emit('progress', 'session idle', sid);
    },
  };
};
`);

write('.opencode/roles.json', JSON.stringify(models, null, 2) + '\n');
// Read only AGENT_MODE from .env (never print or load other keys).
function envKey(k) { try { const m = fs.readFileSync(p('.env'), 'utf8').match(new RegExp('^(?:export +)?' + k + '=["\']?([A-Za-z0-9_.-]+)["\']?[ \\t]*\\r?(?:#.*)?$', 'm')); return m ? m[1] : ''; } catch { return ''; } }
const json = JSON.stringify(out, null, 2) + '\n';
if (CHECK) {
  const cur = fs.existsSync(p('opencode.json')) ? fs.readFileSync(p('opencode.json'), 'utf8') : '';
  console.log(cur === json ? 'opencode.json up to date' : 'opencode.json is STALE - run: node scripts/sync-opencode.js');
  process.exit(cur === json ? 0 : 1);
}
fs.writeFileSync(p('opencode.json'), json);
if (!fs.existsSync(p('AGENTS.md'))) {
  fs.writeFileSync(p('AGENTS.md'),
    '# AGENTS.md\n\nThis workspace is shared by Claude Code and opencode. Read `CLAUDE.md` (rules) and `PROJECT.md` (project config) first.\nSkills live in `.claude/skills/`. Peer messaging: see `docs/guide/reference/opencode-integration.md` (tools `send_message`, `read_inbox`, `wait_for_message` from the `agent-bridge` MCP server; your name is `opencode`).\n');
}
console.log(`Generated opencode.json from ${srcMcp} (${Object.keys(out.mcp).length} MCP servers), ${nAgents} agents, ${nCmds} commands. Mode: AGENT_MODE=${process.env.AGENT_MODE || envKey('AGENT_MODE') || 'hybrid'}. Restart the opencode server to apply.`);
