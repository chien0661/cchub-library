// agent-bridge claims: path normalization and overlap rules. Single source of truth: index.js and
// the CCHub PreToolUse hook (which loads this file by absolute path) both use it. Zero dependencies.
import fs from 'node:fs';
import path from 'node:path';

export const RESOURCE_PREFIX = 'resource:';
export const isResource = (k) => typeof k === 'string' && k.startsWith(RESOURCE_PREFIX);

/**
 * Claim key for a path or a resource.
 * - `resource:<name>[:<sub>]` is an opaque key (db, port:5180, preview): trimmed, never path-normalized.
 * - A path is resolved against `cwd`, then made relative to `root` (default `cwd`, which is the old behaviour).
 *   Paths outside root keep their `../` prefix.
 * Returns '' for an empty key (callers filter it out).
 */
export function normPath(x, cwd = process.cwd(), root = cwd) {
  const s = String(x).trim();
  if (isResource(s)) { const k = s.replace(/:+$/, '').replace(/\s+/g, ''); return k === 'resource' || k === 'resource:' ? '' : k; }
  const abs = path.resolve(cwd, s);
  const rel = path.relative(path.resolve(root), abs).replace(/\\/g, '/');
  const key = (rel === '' ? '.' : rel).replace(/\/+$/, '');
  return isResource(key) ? './' + key : key; // a file literally named resource:x must not look like a resource key
}

/** Two claim keys conflict: equal, or one covers the other. Resources never meet files; `.` covers files only. */
export function overlap(a, b) {
  const ra = isResource(a), rb = isResource(b);
  if (ra || rb) return ra && rb && (a === b || a.startsWith(b + ':') || b.startsWith(a + ':'));
  return a === b || a === '.' || b === '.' || a.startsWith(b + '/') || b.startsWith(a + '/');
}

export const pidAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export const peerAlive = (p) => !!(p && p.pid && pidAlive(p.pid));
export const readPeerFile = (peersDir, name) => { try { return JSON.parse(fs.readFileSync(path.join(peersDir, `${name}.json`), 'utf8')); } catch { return null; } };

/** Valid while the TTL has not passed and the owner is me or an alive peer (a dead peer's claims lapse at once). */
export const validClaim = (c, me, peersDir) => Date.parse(c.expires) > Date.now() && (c.owner === me || peerAlive(readPeerFile(peersDir, c.owner)));

/** Valid claims of `locksFile` (another owner's only when `me` is given and `others` is true). */
export function readClaimsFile(locksFile) { try { return JSON.parse(fs.readFileSync(locksFile, 'utf8')).claims || []; } catch { return []; } }

/** First live claim of someone else that overlaps `key`, or undefined. */
export function findConflict(key, locksFile, peersDir, me) {
  return readClaimsFile(locksFile).find((c) => c.owner !== me && validClaim(c, me, peersDir) && overlap(key, c.path));
}
