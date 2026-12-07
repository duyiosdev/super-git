import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = () => process.env.MGC_HOME || path.join(os.homedir(), '.my-git-client');
const file = () => path.join(dir(), 'config.json');
const defaults = () => ({
  roots: ['D:\\', 'E:\\'], cloneRoot: 'E:\\Workspaces', favorites: [], auto: {},
  presets: [
    { name: 'Commit message', prompt: 'Write a concise commit message (subject line + optional short body) for the staged changes. Output only the message.' },
    { name: 'Explain commit', prompt: 'Explain what this commit does and why, briefly.' },
    { name: 'Review diff', prompt: 'Review this diff: point out bugs, risks and improvements.' },
    { name: 'Summarize since last pull', prompt: 'Summarize the changes that came in since the last pull (use git log/diff against the previous HEAD or ORIG_HEAD).' },
  ],
  hostAliases: {}, repos: [], remoteRepos: [],
});

// Favorites are exact local paths; legacy remote-key entries that match local clones expand to all those clone paths.
// Key entries with no local clone stay as keys (remote-only favorites).
export function migrateFavorites(favs, repos) {
  const out = [], seen = new Set();
  const add = f => { const k = f.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(f); } };
  for (const f of favs || []) {
    const clones = (repos || []).filter(r => r.key === f && r.path.toLowerCase() !== f.toLowerCase());
    if (clones.length) clones.forEach(r => add(r.path)); else add(f);
  }
  return out;
}
export function loadConfig() {
  let c;
  try { c = { ...defaults(), ...JSON.parse(fs.readFileSync(file(), 'utf8')) }; }
  catch { return defaults(); }
  c.favorites = migrateFavorites(c.favorites, c.repos);
  setAliases(c.hostAliases);
  return c;
}
export function saveConfig(obj) {
  setAliases(obj.hostAliases);
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = file() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file());
}

// GIT_OPTIONAL_LOCKS=0: our reads (status) must not rewrite .git/index, or the repo watcher would see its own writes
const env = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' });

export function git(cwd, args, { onData } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn('git', args, { cwd, env: env(), windowsHide: true });
    let stdout = '', stderr = '';
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', c => { stdout += c; onData?.(c, 'out'); });
    p.stderr.on('data', c => { stderr += c; onData?.(c, 'err'); });
    p.on('error', reject);
    p.on('close', code => resolve({ stdout, stderr, code }));
  });
}

// Host aliases ({ oldHost: canonicalHost }) come from the user's config (Settings popup); kept in sync by load/saveConfig.
let HOSTMAP = {};
export const setAliases = a => { HOSTMAP = Object.fromEntries(Object.entries(a || {}).map(([k, v]) => [String(k).toLowerCase(), String(v).toLowerCase()])); };
export function normalizeUrl(url) {
  if (!url) return '';
  url = String(url).trim();
  let host, p;
  let m = url.match(/^[\w.+-]+:\/\/(?:[^@\/]*@)?([^\/:]+)(?::\d+)?\/(.*)$/);
  if (m) [, host, p] = m;
  else if ((m = url.match(/^(?:[^@\/]+@)?([^:\/]+):(.*)$/))) [, host, p] = m;
  else return '';
  let s = p.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '').split('/');
  if (s[0] === 'scm') s = s.slice(1);
  else if (s[0] === 'projects' && s[2] === 'repos') s = [s[1], s[3]];
  host = host.toLowerCase();
  return ((HOSTMAP[host] || host) + '/' + s.join('/').replace(/\.git$/i, '')).toLowerCase();
}
export const repoKey = r => normalizeUrl(r.remoteUrl) || r.path;

const norm = p => path.resolve(String(p)).toLowerCase();
export function assertRepo(p) {
  if (!p || typeof p !== 'string') throw new Error('path required');
  const r = loadConfig().repos.find(r => norm(r.path) === norm(p));
  if (!r) throw new Error('unknown repo: ' + p);
  return r.path;
}

export function credential(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const p = spawn('git', ['credential', 'fill'], { env: { ...env(), GCM_INTERACTIVE: 'never' }, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', c => out += c); p.stderr.on('data', c => err += c);
    p.on('error', reject);
    p.on('close', code => {
      const o = Object.fromEntries(out.split(/\r?\n/).filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
      if (code !== 0 || !o.password) return reject(new Error('no stored credential for ' + u.host + (err ? ': ' + err.trim().split('\n')[0] : '')));
      resolve({ username: o.username || '', password: o.password });
    });
    p.stdin.end(`protocol=${u.protocol.slice(0, -1)}\nhost=${u.host}\npath=${u.pathname.replace(/^\//, '')}\n\n`);
  });
}

export function sse(res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  return {
    send: o => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(o)}\n\n`); },
    end: () => { if (!res.writableEnded) res.end(); },
  };
}

// Commit-message context sent to Claude in ONE call (no tools): recent log + full --stat + a filtered, capped diff.
// Generated/binary files are listed in the stat only; each file's diff and the total are capped so the prompt stays small.
const NOISE = /\.(bin|meta|asset|prefab|unity|mat|anim|controller|png|jpe?g|gif|psd|tga|fbx|wav|mp3|ogg|ttf|otf|dll|so|a|aar|jar|zip|lock)$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Packages\/packages-lock\.json)$|\.min\.(js|css)$/i;
export function commitContext({ log = '', stat = '', status = '', diff = '' }, { perFile = 3000, total = 20000 } = {}) {
  const parts = diff.split(/^(?=diff --git )/m).filter(s => s.startsWith('diff --git '));
  const out = []; let used = 0, skipped = 0;
  for (const d of parts) {
    const f = (d.match(/^diff --git a\/(.+?) b\//) || [])[1] || '';
    if (NOISE.test(f) || /^Binary files /m.test(d)) { skipped++; continue; }
    const t = d.length > perFile ? d.slice(0, perFile) + '\n… (file diff truncated)\n' : d;
    if (used + t.length > total) { out.push(`… (${parts.length - out.length - skipped} more file diffs omitted, see stat)\n`); break; }
    out.push(t); used += t.length;
  }
  // keep the first lines and the last one (git's "N files changed" summary)
  const cap = (t, n) => { const l = t.trim().split('\n'); return l.length <= n ? l.join('\n') : [...l.slice(0, n - 1), `… (${l.length - n} more lines)`, l.at(-1)].join('\n'); };
  return [log.trim() && 'Recent commits (match their style/language):\n' + log.trim(),
    'Changed files (stat):\n' + cap(stat, 150),
    status.trim() && 'Status (?? = new untracked file):\n' + cap(status, 60),
    skipped && `(${skipped} binary/generated file diffs left out; see stat)`,
    'Diff:\n' + (out.join('') || '(no textual diff)')].filter(Boolean).join('\n\n');
}
