import { loadConfig, git } from './core.js';

const log = [];
const status = {};
const last = new Map(); // `${path}|${action}` -> ms
let running = 0;
const MAX = 3;

const push = (path, action, ok, message) => {
  log.push({ time: new Date().toISOString(), path, action, ok, message });
  if (log.length > 100) log.shift();
};

export async function refreshStatus(path) {
  const st = status[path] || (status[path] = { ahead: 0, behind: 0, dirty: false, lastFetch: null });
  const s = await git(path, ['status', '--porcelain=v2', '--branch']);
  const ab = /# branch\.ab \+(\d+) -(\d+)/.exec(s.stdout);
  st.dirty = /^[12?u] /m.test(s.stdout);
  st.branch = /^# branch\.head (.+)$/m.exec(s.stdout)?.[1] || null;
  st.ahead = ab ? +ab[1] : 0;
  st.behind = ab ? +ab[2] : 0;
  return st;
}

export async function runAction(path, action) {
  try {
    if (action === 'fetch') {
      const r = await git(path, ['fetch', '--all', '--prune']);
      (status[path] || (status[path] = { ahead: 0, behind: 0, dirty: false })).lastFetch = new Date().toISOString();
      push(path, action, r.code === 0, r.code === 0 ? 'ok' : r.stderr.trim().slice(0, 300));
    } else {
      const dirty = (await git(path, ['status', '--porcelain'])).stdout.trim() !== '';
      const ff = (await git(path, ['merge-base', '--is-ancestor', 'HEAD', '@{u}'])).code === 0;
      if (dirty || !ff) push(path, action, false, 'skipped: ' + (dirty ? 'dirty' : 'diverged'));
      else {
        const r = await git(path, ['pull', '--ff-only']);
        push(path, action, r.code === 0, r.code === 0 ? r.stdout.trim().split('\n').pop() : r.stderr.trim().slice(0, 300));
      }
    }
    await refreshStatus(path);
  } catch (e) { push(path, action, false, e.message); }
}

export async function tick(now = Date.now()) {
  const cfg = loadConfig();
  const paths = new Set(Object.keys(cfg.auto || {}));
  const favs = new Set((cfg.favorites || []).map(f => f.toLowerCase())); // favorites are local paths (legacy: remote keys)
  for (const r of cfg.repos || []) if (favs.has(r.path.toLowerCase()) || favs.has(r.key)) paths.add(r.path);
  const work = [];
  for (const p of paths) {
    for (const action of ['fetch', 'pull']) {
      const c = cfg.auto?.[p]?.[action];
      if (!c?.on) continue;
      const id = p + '|' + action;
      if (now - (last.get(id) || 0) < (c.intervalMin || 10) * 60000 || running >= MAX) continue;
      last.set(id, now);
      running++;
      work.push(runAction(p, action).finally(() => running--));
    }
  }
  await Promise.all(work);
  // initial status for configured/favorite repos that have none yet
  for (const p of paths) if (!status[p]) await refreshStatus(p).catch(() => {});
}

export function start() {
  setInterval(() => tick().catch(() => {}), 30000).unref();
  tick().catch(() => {});
}

export const routes = {
  'GET /api/auto/log': async () => log.slice(-100),
  'GET /api/auto/status': async () => status,
};
