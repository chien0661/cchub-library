// Attachments for send_message: files/folders of the sender's checkout are copied (a snapshot) into
// <bridge dir>/inbox/<message id>/<relative path>. Sessions of the project on this machine share that folder;
// the CCHub daemon carries it to other machines with the relayed line.
import fs from 'node:fs';
import path from 'node:path';

export const MAX_ATTACH_BYTES = 50 * 1024 * 1024;
export const MAX_ATTACH_FILES = 500;
const SKIP = new Set(['.git', 'node_modules', '.agent-bridge']);

export const inboxOf = (dir, id) => path.join(dir, 'inbox', id);

/** Resolve `p` (relative to `base`, or absolute) to a path inside `root`; returns its root-relative form or throws. */
export function insideRoot(p, base, root) {
  const realRoot = fs.realpathSync(root);
  let real;
  try { real = fs.realpathSync(path.resolve(base, String(p))); } catch { throw new Error(`attach: ${p} does not exist`); }
  const rel = path.relative(realRoot, real);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`attach: ${p} is outside the checkout (${root}); only files of this project can be sent`);
  return rel.split(path.sep).join('/');
}

/** Files under the given root-relative paths (folders walked; symlinks, .git, node_modules skipped). Throws over the limits. */
export function collect(root, rels) {
  const out = [];
  let bytes = 0;
  const add = (rel) => {
    const abs = path.join(root, rel);
    const st = fs.lstatSync(abs);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(abs).sort()) if (!SKIP.has(name)) add(`${rel}/${name}`);
      return;
    }
    if (!st.isFile()) return;
    bytes += st.size;
    out.push({ rel, abs, size: st.size });
    if (out.length > MAX_ATTACH_FILES) throw new Error(`attach: more than ${MAX_ATTACH_FILES} files; send a smaller folder`);
    if (bytes > MAX_ATTACH_BYTES) throw new Error(`attach: more than ${MAX_ATTACH_BYTES >> 20} MB; send fewer files (big data belongs in git or shared storage)`);
  };
  for (const r of rels) add(r);
  return { files: out, bytes };
}

/** Validate and copy the attachments of message `id`. Returns the root-relative paths as given (deduped) and the totals. */
export function snapshot(dir, id, paths, base, root) {
  const rels = [...new Set(paths.map((p) => insideRoot(p, base, root)))];
  const { files, bytes } = collect(fs.realpathSync(root), rels);
  if (!files.length) throw new Error('attach: nothing to send (empty folder or only skipped files)');
  const dest = inboxOf(dir, id);
  for (const f of files) {
    const to = path.join(dest, f.rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(f.abs, to);
  }
  return { attach: rels, files: files.length, bytes };
}
