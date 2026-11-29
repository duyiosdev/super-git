import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, saveConfig, git, normalizeUrl, repoKey, credential } from './core.js';

let refreshing = false;
let errors = [];

export function parseGithub(arr) {
  return arr.map(r => ({
    provider: 'github', owner: r.owner?.login || r.full_name.split('/')[0], name: r.name,
    key: normalizeUrl(r.clone_url), cloneUrl: r.clone_url, webUrl: r.html_url,
    private: !!r.private, description: r.description || '',
  }));
}

export function parseBitbucket(page) {
  return (page.values || []).map(r => {
    const cloneUrl = r.links?.clone?.find(l => l.name === 'http')?.href || '';
    return {
      provider: 'bitbucket', owner: r.project?.key || '', name: r.slug || r.name,
      key: normalizeUrl(cloneUrl), cloneUrl, webUrl: r.links?.self?.[0]?.href || '',
      private: r.public === false, description: r.description || '',
    };
  }).filter(r => r.cloneUrl);
}

const basic = c => 'Basic ' + Buffer.from(`${c.username}:${c.password}`).toString('base64');

async function getJson(url, auth, extra = {}) {
  const res = await fetch(url, { headers: { Authorization: auth, Accept: 'application/json', 'User-Agent': 'super-git', ...extra } });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res;
}

async function fetchGithub() {
  const auth = basic(await credential('https://github.com'));
  const out = [];
  let url = 'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member';
  while (url) {
    const res = await getJson(url, auth, { Accept: 'application/vnd.github+json' });
    out.push(...parseGithub(await res.json()));
    url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') || '')?.[1];
  }
  return out;
}

// Parses `git config --get-regexp` output into distinct Bitbucket base URLs.
// `aliases` ({ oldHost: canonicalHost }) maps legacy hosts onto the canonical one.
export function parseBases(text, aliases = {}) {
  const bases = new Set();
  for (const line of text.split('\n')) {
    const m = /^credential\.(.+)\.provider\s+bitbucket\s*$/.exec(line.trim());
    if (!m) continue;
    let b = m[1];
    for (const [from, to] of Object.entries(aliases)) if (from) b = b.split(from).join(to);
    bases.add(b.replace(/\/$/, ''));
  }
  return [...bases];
}

async function bitbucketBases() {
  const r = await git(process.cwd(), ['config', '--global', '--get-regexp', '^credential\\..*\\.provider$']);
  return parseBases(r.stdout, loadConfig().hostAliases);
}

async function fetchBitbucket(base) {
  const auth = basic(await credential(base));
  const out = [];
  let start = 0;
  for (;;) {
    const page = await (await getJson(`${base}/rest/api/1.0/repos?limit=100&start=${start}`, auth)).json();
    out.push(...parseBitbucket(page));
    if (page.isLastPage !== false) break;
    start = page.nextPageStart;
  }
  return out;
}

export async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const errs = [], all = [];
    const jobs = [['github', fetchGithub()]];
    try { for (const b of await bitbucketBases()) jobs.push(['bitbucket', fetchBitbucket(b)]); }
    catch (e) { errs.push({ provider: 'bitbucket', message: e.message }); }
    for (const [provider, p] of jobs) {
      try { all.push(...await p); } catch (e) { errs.push({ provider, message: e.message }); }
    }
    errors = errs;
    // keep cached entries of a provider that failed
    const failed = new Set(errs.map(e => e.provider));
    const cfg = loadConfig();
    cfg.remoteRepos = [...all, ...(cfg.remoteRepos || []).filter(r => failed.has(r.provider))];
    // only a fully successful refresh counts as fresh, so a failed provider is retried on next start
    cfg.remoteFetchedAt = errs.length ? 0 : Date.now();
    saveConfig(cfg);
  } finally { refreshing = false; }
}

const MAX_AGE = 6 * 3600e3;
export const isStale = (cfg, now = Date.now()) => !(cfg.remoteRepos || []).length || !(now - (cfg.remoteFetchedAt || 0) < MAX_AGE);
// called by server.js after listen: fill an empty/old cache without user action
export function start() { if (isStale(loadConfig())) refresh().catch(() => {}); }

export const routes = {
  'GET /api/remote-repos': async () => {
    const cfg = loadConfig(), local = new Map();
    for (const r of cfg.repos || []) local.set(r.key, [...(local.get(r.key) || []), r.path]);
    const repos = (cfg.remoteRepos || []).map(r => {
      const localPaths = local.get(r.key) || [];
      return { ...r, cloned: localPaths.length > 0, localPath: localPaths[0] || null, localPaths };
    });
    return { refreshing, repos, errors };
  },
  'POST /api/remote-repos/refresh': async () => {
    refresh().catch(() => {});
    return { refreshing: true };
  },
  'POST /api/clone': async (ctx) => {
    const { cloneUrl, dest } = ctx.body || {};
    if (!cloneUrl || !dest) throw new Error('cloneUrl and dest required');
    if (/^-/.test(cloneUrl)) throw new Error('invalid cloneUrl');
    if (fs.existsSync(dest) && (!fs.statSync(dest).isDirectory() || fs.readdirSync(dest).length)) throw new Error('dest exists and is not empty');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const s = ctx.sse();
    try {
      const r = await git(path.dirname(dest), ['clone', '--progress', cloneUrl, dest], {
        onData: (chunk, kind) => s.send({ type: kind, text: String(chunk) }),
      });
      if (r.code === 0) {
        const cfg = loadConfig();
        const entry = { path: dest, name: path.basename(dest), remoteUrl: cloneUrl };
        entry.key = repoKey(entry);
        cfg.repos = (cfg.repos || []).filter(x => x.path !== dest).concat(entry);
        saveConfig(cfg);
      }
      s.send({ type: 'done', code: r.code });
    } catch (e) { s.send({ type: 'error', message: e.message }); }
    s.end();
  },
};
