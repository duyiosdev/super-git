import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { git, loadConfig, saveConfig, assertRepo, commitContext } from './core.js';
import { scan, state, repoInfo } from './scan.js';

const SEP = '\x1f', REC = '\x1e';
async function G(p, args) {
  const r = await git(assertRepo(p), args);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || 'git failed: ' + args[0]);
  return r.stdout;
}
// Windows caps a command line at ~32k chars; split long path lists so spawn doesn't fail with ENAMETOOLONG.
const chunks = (fl, max = 20000) => { const out = []; let cur = [], n = 0; for (const f of fl) { if (cur.length && n + f.length + 3 > max) { out.push(cur); cur = []; n = 0; } cur.push(f); n += f.length + 3; } if (cur.length) out.push(cur); return out; };
const files = b => { if (!Array.isArray(b.files) || !b.files.length || b.files.some(f => typeof f !== 'string')) throw new Error('files required'); return b.files; };
const hash = h => { if (!/^[0-9a-f]{4,64}$/i.test(h || '')) throw new Error('bad hash'); return h; };
const name = n => { if (!n || typeof n !== 'string' || n.startsWith('-')) throw new Error('bad name'); return n; };
const ok = () => ({ ok: true });
const LOGFMT = `%H${SEP}%P${SEP}%D${SEP}%an${SEP}%ae${SEP}%aI${SEP}%s${REC}`;
const parseLog = out => out.split(REC).map(s => s.trim()).filter(Boolean).map(s => {
  const [h, p, d, author, email, date, subject] = s.split(SEP);
  return { hash: h, parents: p ? p.split(' ') : [], refs: d ? d.split(', ') : [], author, email, date, subject };
});

function stream(args) {
  return async ({ query, body, sse }) => {
    const p = assertRepo(body.path || query.path);
    const s = sse();
    try {
      const r = await git(p, args, { onData: (t, k) => s.send({ type: k, text: t }) });
      s.send({ type: 'done', code: r.code });
    } catch (e) { s.send({ type: 'error', message: e.message }); }
    s.end();
  };
}

const publicCfg = ({ repos, remoteRepos, ...c }) => c;

export const routes = {
  'GET /api/config': async () => publicCfg(loadConfig()),
  'PUT /api/config': async ({ body }) => {
    const cfg = loadConfig();
    for (const k of ['roots', 'cloneRoot', 'favorites', 'auto', 'presets', 'hostAliases']) if (k in body) cfg[k] = body[k];
    saveConfig(cfg);
    return publicCfg(cfg);
  },
  'GET /api/repos': async () => ({ scanning: state.scanning, repos: loadConfig().repos }),
  'POST /api/repos/scan': async () => { scan().catch(e => console.warn('scan failed:', e.message)); return { scanning: true }; },
  'POST /api/repos/add': async ({ body }) => {
    const p = path.resolve(String(body.path || ''));
    if (!fs.existsSync(path.join(p, '.git'))) throw new Error('not a git repo: ' + p);
    const cfg = loadConfig(), info = await repoInfo(p);
    if (!cfg.repos.some(r => r.path.toLowerCase() === p.toLowerCase())) { cfg.repos.push(info); saveConfig(cfg); }
    return info;
  },

  'GET /api/git/status': async ({ query }) => {
    const out = await G(query.path, ['status', '--porcelain=v2', '-b', '-z', '--untracked-files=all']);
    const r = { branch: null, upstream: null, ahead: 0, behind: 0, files: [] };
    const t = out.split('\0');
    for (let i = 0; i < t.length; i++) {
      const l = t[i];
      if (l.startsWith('# branch.head ')) r.branch = l.slice(14);
      else if (l.startsWith('# branch.upstream ')) r.upstream = l.slice(18);
      else if (l.startsWith('# branch.ab ')) { const m = l.match(/\+(\d+) -(\d+)/); r.ahead = +m[1]; r.behind = +m[2]; }
      else if (l[0] === '1') r.files.push({ path: l.split(' ').slice(8).join(' '), x: l[2], y: l[3] });
      else if (l[0] === '2') { r.files.push({ path: l.split(' ').slice(9).join(' '), x: l[2], y: l[3] }); i++; }
      else if (l[0] === 'u') r.files.push({ path: l.split(' ').slice(10).join(' '), x: l[2], y: l[3] });
      else if (l[0] === '?') r.files.push({ path: l.slice(2), x: '?', y: '?' });
    }
    return r;
  },
  'GET /api/git/branches': async ({ query }) => {
    const cur = (await G(query.path, ['branch', '--show-current'])).trim();
    const local = (await G(query.path, ['for-each-ref', '--format=%(refname:short)%09%(upstream:short)%09%(upstream:track,nobracket)', 'refs/heads']))
      .split('\n').filter(Boolean).map(l => {
        const [n, upstream, tr] = l.split('\t');
        return { name: n, upstream, ahead: +(tr.match(/ahead (\d+)/)?.[1] || 0), behind: +(tr.match(/behind (\d+)/)?.[1] || 0) };
      });
    const remote = (await G(query.path, ['for-each-ref', '--format=%(refname:lstrip=2)', 'refs/remotes'])).split('\n').filter(n => n && !n.endsWith('/HEAD'));
    return { current: cur, local, remote };
  },
  'GET /api/git/log': async ({ query }) => {
    const args = ['log', '--topo-order', `--skip=${+query.skip || 0}`, `--max-count=${+query.limit || 200}`, `--format=${LOGFMT}`];
    if (query.all === '1') args.push('--all');
    const r = await git(assertRepo(query.path), args);
    if (r.code !== 0) return []; // empty repo (no commits)
    return parseLog(r.stdout);
  },
  'GET /api/git/filelog': async ({ query }) => {
    if (!query.file) throw new Error('file required');
    const r = await git(assertRepo(query.path), ['log', '--follow', '--max-count=200', `--format=${LOGFMT}`, '--', query.file]);
    return r.code === 0 ? parseLog(r.stdout) : [];
  },
  'GET /api/git/blame': async ({ query }) => {
    if (!query.file) throw new Error('file required');
    const args = ['blame', '--line-porcelain', ...(query.hash ? [hash(query.hash)] : []), '--', query.file];
    const rows = []; let cur = {};
    for (const l of (await G(query.path, args)).split('\n')) {
      if (l[0] === '\t') { rows.push({ ...cur, text: l.slice(1) }); cur = {}; }
      else if (/^[0-9a-f]{40} /.test(l)) cur.hash = l.slice(0, 40);
      else if (l.startsWith('author ')) cur.author = l.slice(7);
      else if (l.startsWith('author-time ')) cur.time = +l.slice(12) * 1000;
    }
    return { rows };
  },
  'GET /api/git/commit': async ({ query }) => {
    const h = hash(query.hash);
    const [hh, author, email, date, ...msg] = (await G(query.path, ['show', '-s', `--format=%H${SEP}%an${SEP}%ae${SEP}%aI${SEP}%B`, h])).split(SEP);
    const t = (await G(query.path, ['diff-tree', '--root', '-r', '--name-status', '-z', '--no-commit-id', '-m', '--first-parent', h])).split('\0');
    const fl = [];
    for (let i = 0; i + 1 < t.length; i += 2) fl.push({ status: t[i], path: t[i + 1] });
    return { hash: hh, author, email, date, message: msg.join(SEP).trim(), files: fl };
  },
  'GET /api/git/diff': async ({ query }) => {
    const { path: p, file } = query;
    if (!file) throw new Error('file required');
    if (query.hash) return { text: await G(p, ['show', '--format=', '-m', '--first-parent', hash(query.hash), '--', file]) };
    const staged = query.staged === '1';
    let text = await G(p, ['diff', ...(staged ? ['--cached'] : []), '--', file]);
    if (!text && !staged && (await G(p, ['ls-files', '--others', '--exclude-standard', '--', file])).trim()) {
      text = (await git(assertRepo(p), ['diff', '--no-index', '--', '/dev/null', file])).stdout; // exit 1 = differences
    }
    return { text };
  },

  // Everything Claude needs to write a commit message, in one bounded text (staged=1: staged changes, else working tree)
  'GET /api/git/commit-context': async ({ query }) => {
    const p = query.path, c = query.staged === '1' ? ['--cached'] : [];
    const [log, stat, status, diff] = await Promise.all([G(p, ['log', '-5', '--oneline']).catch(() => ''), G(p, ['diff', ...c, '--stat=120']),
      c.length ? '' : G(p, ['status', '--short']), G(p, ['diff', ...c])]);
    return { text: commitContext({ log, stat, status, diff }) };
  },

  'POST /api/git/stage': async ({ body }) => { for (const c of chunks(files(body))) await G(body.path, ['add', '-A', '--', ...c]); return ok(); },
  'POST /api/git/unstage': async ({ body }) => {
    for (const c of chunks(files(body))) {
      const r = await git(assertRepo(body.path), ['reset', '-q', '--', ...c]);
      if (r.code !== 0) await G(body.path, ['rm', '--cached', '-r', '-q', '--', ...c]); // no HEAD yet
    }
    return ok();
  },
  'POST /api/git/discard': async ({ body }) => {
    const fl = files(body);
    let out = '';
    for (const c of chunks(fl)) out += (await G(body.path, ['ls-files', '--', ...c])) + '\n';
    const tracked = out.split('\n').filter(Boolean), trackedSet = new Set(tracked);
    const rest = fl.filter(f => !trackedSet.has(f.replace(/\\/g, '/')));
    for (const c of chunks(tracked)) await G(body.path, ['checkout', '--', ...c]);
    for (const c of chunks(rest)) await G(body.path, ['clean', '-fd', '--', ...c]);
    return ok();
  },
  'POST /api/git/commit': async ({ body }) => {
    const a = ['commit'];
    if (body.amend) a.push('--amend');
    if (body.message) a.push('-m', body.message); else if (body.amend) a.push('--no-edit'); else throw new Error('message required');
    await G(body.path, a);
    return ok();
  },
  'POST /api/git/checkout': async ({ body }) => { await G(body.path, ['checkout', name(body.branch)]); return ok(); },
  'POST /api/git/branch/create': async ({ body }) => { await G(body.path, ['branch', name(body.name), ...(body.from ? [name(body.from)] : [])]); return ok(); },
  'POST /api/git/branch/delete': async ({ body }) => { await G(body.path, ['branch', body.force ? '-D' : '-d', name(body.name)]); return ok(); },
  'POST /api/git/stash/push': async ({ body }) => { await G(body.path, ['stash', 'push', ...(body.message ? ['-m', body.message] : [])]); return ok(); },
  'POST /api/git/stash/pop': async ({ body }) => { await G(body.path, ['stash', 'pop']); return ok(); },
  'POST /api/git/fetch': stream(['fetch', '--all', '--prune', '--progress']),
  'POST /api/git/pull': stream(['pull', '--ff-only', '--progress']),
  'POST /api/git/push': stream(['push', '--progress']),

  // commit context-menu actions
  'POST /api/git/checkout-commit': async ({ body }) => { await G(body.path, ['checkout', '--detach', hash(body.hash)]); return ok(); },
  'POST /api/git/reset': async ({ body }) => {
    if (!['soft', 'mixed', 'hard'].includes(body.mode)) throw new Error('bad mode');
    await G(body.path, ['reset', '--' + body.mode, hash(body.hash)]); return ok();
  },
  'POST /api/git/cherry-pick': async ({ body }) => { await G(body.path, ['cherry-pick', hash(body.hash)]); return ok(); },
  'POST /api/git/revert': async ({ body }) => { await G(body.path, ['revert', '--no-edit', hash(body.hash)]); return ok(); },
  'POST /api/git/tag': async ({ body }) => { await G(body.path, ['tag', name(body.name), hash(body.hash)]); return ok(); },
  'POST /api/git/ignore': async ({ body }) => {
    const p = assertRepo(body.path), f = path.join(p, '.gitignore');
    const cur = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const add = files(body).map(x => '/' + x.replace(/\\/g, '/').replace(/^\/+/, '')).filter(x => !cur.split(/\r?\n/).includes(x));
    if (add.length) fs.appendFileSync(f, (cur && !cur.endsWith('\n') ? '\n' : '') + add.join('\n') + '\n');
    return ok();
  },
  // open Explorer with the repo (or a file inside it) selected
  'POST /api/reveal': async ({ body }) => {
    const p = assertRepo(body.path), t = body.file ? path.resolve(p, body.file) : p;
    if (!t.toLowerCase().startsWith(p.toLowerCase())) throw new Error('path outside repo');
    spawn('explorer.exe', [fs.existsSync(t) ? '/select,' + t : p], { detached: true, stdio: 'ignore' }).unref();
    return ok();
  },
  // native folder picker on this machine (server runs locally)
  'POST /api/pick-folder': async ({ body }) => {
    const ps = 'Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = $env:MGC_PICK_TITLE; ' +
      '$d.ShowNewFolderButton = $true; if ($env:MGC_PICK_START) { $d.SelectedPath = $env:MGC_PICK_START }; ' +
      '$f = New-Object System.Windows.Forms.Form -Property @{TopMost=$true}; if ($d.ShowDialog($f) -eq "OK") { [Console]::Out.Write($d.SelectedPath) }';
    const out = await new Promise((resolve, reject) => {
      const c = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], { env: { ...process.env, MGC_PICK_TITLE: String(body.title || 'Select folder'), MGC_PICK_START: String(body.start || '') } });
      let s = ''; c.stdout.on('data', d => s += d); c.on('error', reject); c.on('close', () => resolve(s.trim()));
    });
    return { path: out || null };
  },
};
