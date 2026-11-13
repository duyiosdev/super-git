// Copies lib/{remote,scheduler,claude}.js next to a stub core.js so tests don't depend on the real core/config.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const stub = { config: { repos: [], remoteRepos: [], favorites: [], auto: {} } };
globalThis.__stub = stub;

const STUB = `
import { spawn } from 'node:child_process';
const S = globalThis.__stub;
export const loadConfig = () => structuredClone(S.config);
export const saveConfig = (c) => { S.config = structuredClone(c); };
export const normalizeUrl = (u) => u.toLowerCase().replace(/^[a-z+]+:\\/\\//, '').replace(/^[^@/]+@/, '').replace(/:\\d+/, '').replace(/\\.git$/, '').replace(/\\/scm\\//, '/');
export const repoKey = (r) => normalizeUrl(r.remoteUrl || '') || r.path;
export const assertRepo = (p) => { if (!S.config.repos.some(r => r.path === p)) throw new Error('unknown repo'); };
export const credential = async () => ({ username: 'u', password: 'p' });
export const git = (cwd, args) => new Promise((res) => {
  const c = spawn('git', args, { cwd, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  let stdout = '', stderr = '';
  c.stdout.on('data', d => stdout += d); c.stderr.on('data', d => stderr += d);
  c.on('close', code => res({ stdout, stderr, code }));
});
`;

export async function stage(mod) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mgc-'));
  const src = path.resolve(import.meta.dirname, '../lib');
  for (const f of ['remote.js', 'scheduler.js', 'claude.js']) fs.copyFileSync(path.join(src, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'core.js'), STUB);
  return import(pathToFileURL(path.join(dir, mod)).href);
}

export function sh(cwd, cmd) {
  return new Promise((res, rej) => {
    const c = spawn('git', cmd, { cwd });
    let e = '';
    c.stderr.on('data', d => e += d);
    c.on('close', code => code ? rej(new Error(e)) : res());
  });
}
