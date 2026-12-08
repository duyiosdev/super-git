import fs from 'node:fs/promises';
import path from 'node:path';
import { git, loadConfig, saveConfig, repoKey } from './core.js';

export const state = { scanning: false };
const SKIP = new Set(['node_modules', 'library', '$recycle.bin', 'system volume information']);

export async function repoInfo(p) {
  const r = { path: p, name: path.basename(p), remoteUrl: '' };
  try { r.remoteUrl = (await git(p, ['config', '--get', 'remote.origin.url'])).stdout.trim(); } catch {}
  r.key = repoKey(r);
  return r;
}

async function exists(p) {
  try { await fs.stat(p); return true; } catch { return false; }
}

async function walk(dir, depth, out) {
  let ents;
  try { ents = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
  if (ents.some(e => e.name === '.git')) return void out.push(dir);
  if (depth >= 6) return;
  await Promise.all(ents.filter(e => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name.toLowerCase()))
    .map(e => walk(path.join(dir, e.name), depth + 1, out)));
}

export async function scan() {
  if (state.scanning) return;
  state.scanning = true;
  try {
    const cfg = loadConfig(), found = [];
    await Promise.all(cfg.roots.map(r => walk(r, 0, found)));
    const repos = await Promise.all(found.map(repoInfo));
    // keep manually added repos living outside the scanned roots, but drop ones whose folder is gone
    const roots = cfg.roots.map(r => path.resolve(r).toLowerCase());
    const seen = new Set(repos.map(r => path.resolve(r.path).toLowerCase()));
    const outside = cfg.repos.filter(r => !roots.some(x => path.resolve(r.path).toLowerCase().startsWith(x))
      && !seen.has(path.resolve(r.path).toLowerCase()));
    const alive = await Promise.all(outside.map(async r => await exists(path.join(r.path, '.git')) ? r : null));
    repos.push(...alive.filter(Boolean));
    repos.sort((a, b) => a.name.localeCompare(b.name));
    saveConfig({ ...loadConfig(), repos });
  } finally { state.scanning = false; }
}
