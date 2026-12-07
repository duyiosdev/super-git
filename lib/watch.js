import fs from 'node:fs';
import { assertRepo } from './core.js';

// Pushes {type:'change'} over SSE when files in the repo (worktree or .git refs/HEAD/index) change.
// One fs.watch per repo, shared by all open streams; closed when the last stream disconnects.
const IGNORE = /(^|[\/])\.git[\/](objects|lfs|logs)([\/]|$)|\.lock$|(^|[\/])node_modules([\/]|$)/;
const watchers = new Map(); // path -> { w, subs:Set, t }

function subscribe(p, fn) {
  let e = watchers.get(p);
  if (!e) {
    e = { subs: new Set(), t: null };
    e.w = fs.watch(p, { recursive: true }, (_, f) => {
      if (f && IGNORE.test(f)) return;
      clearTimeout(e.t); // debounce: a checkout or build touches many files at once
      e.t = setTimeout(() => e.subs.forEach(s => s()), 300);
    });
    e.w.on('error', () => {});
    watchers.set(p, e);
  }
  e.subs.add(fn);
  return () => { e.subs.delete(fn); if (!e.subs.size) { clearTimeout(e.t); e.w.close(); watchers.delete(p); } };
}

export const routes = {
  'GET /api/watch': async ({ req, res, query, sse }) => {
    const p = assertRepo(query.path);
    const s = sse();
    const off = subscribe(p, () => s.send({ type: 'change' }));
    const ka = setInterval(() => res.write(': ka\n\n'), 25000);
    req.on('close', () => { off(); clearInterval(ka); });
  },
};
