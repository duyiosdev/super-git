import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertRepo } from './core.js';

const FALLBACK = 'C:\\Users\\Duy NB\\.local\\bin\\claude.exe';
const READ_TOOLS = 'Read Grep Glob Bash(git log:*) Bash(git diff:*) Bash(git status:*) Bash(git show:*)';
const procs = new Map(); // repo path -> child

export function findClaude() {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    for (const n of ['claude.exe', 'claude']) {
      const f = path.join(d, n);
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return f;
    }
  }
  return FALLBACK;
}

// Turns one stream-json stdout line into zero or more SSE events.
export function parseLine(line) {
  let j;
  try { j = JSON.parse(line); } catch { return []; }
  const ev = [];
  if (j.type === 'assistant') {
    for (const c of j.message?.content || []) if (c.type === 'text' && c.text) ev.push({ type: 'text', text: c.text });
  }
  if (j.session_id && (j.type === 'result' || (j.type === 'system' && j.subtype === 'init'))) ev.push({ type: 'session', id: j.session_id });
  return ev;
}

// Chat permission levels: read < edit (Edit/Write) < git (+ every git command) < full (any tool, no prompts)
// On Windows Claude Code runs commands with its PowerShell tool, so every Bash(...) rule is mirrored as PowerShell(...)
const shells = rules => rules.replace(/Bash\(([^)]*)\)/g, 'Bash($1) PowerShell($1)');
const PERMS = { read: shells(READ_TOOLS), edit: shells(READ_TOOLS + ' Edit Write'), git: shells(READ_TOOLS + ' Edit Write Bash(git:*)') };
// The prompt is NOT an argument: it goes to stdin, because a big diff overflows the Windows command line (ENAMETOOLONG)
export function buildArgs({ sessionId, allowEdit, perm, model, effort, noTools }) {
  perm = perm || (allowEdit ? 'edit' : 'read');
  const args = ['-p', '--output-format', 'stream-json', '--verbose'];
  // noTools: pure text answer, skip MCP startup and tools (much faster for one-shot jobs like commit messages)
  if (noTools) args.push('--strict-mcp-config', '--tools', '');
  else if (perm === 'full') args.push('--permission-mode', 'bypassPermissions');
  else args.push('--allowedTools', PERMS[perm] || PERMS.read);
  if (sessionId) args.push('--resume', sessionId);
  if (['haiku', 'sonnet', 'opus'].includes(model)) args.push('--model', model);
  if (['low', 'medium', 'high'].includes(effort)) args.push('--effort', effort);
  return args;
}

// ---------- chat history (~/.my-git-client/chats.json): one record per Claude session, so a chat can be reopened and resumed ----------
const chatsFile = () => path.join(process.env.MGC_HOME || path.join(os.homedir(), '.my-git-client'), 'chats.json');
const MAX_CHATS = 300, MAX_TEXT = 20000;
export function loadChats() { try { const v = JSON.parse(fs.readFileSync(chatsFile(), 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; } }
function saveChats(list) {
  const f = chatsFile(); fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(list)); fs.renameSync(f + '.tmp', f);
}
const cut = t => { t = String(t || ''); return t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) + '\n… (+' + (t.length - MAX_TEXT) + ' chars)' : t; };
// Adds one prompt/reply turn. `prevId` is the session the turn resumed: its record moves to `id` (resume may hand back a new session id).
export function recordTurn(list, { id, prevId, repo, prompt, reply, err, perm, now = Date.now() }) {
  const i = list.findIndex(c => c.id === (prevId || id) || c.id === id);
  const c = i >= 0 ? list.splice(i, 1)[0] : { id, repo, title: '', created: now, msgs: [] };
  c.id = id; c.updated = now; c.perm = perm || c.perm || 'read';
  if (!c.title) c.title = String(prompt).trim().split('\n')[0].slice(0, 80) || '(untitled)';
  c.msgs.push({ role: 'user', text: cut(prompt) }, { role: 'assistant', text: cut(reply), ...(err ? { err } : {}) });
  list.unshift(c);
  return list.slice(0, MAX_CHATS);
}
const sameRepo = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

export const routes = {
  'GET /api/claude/chats': async (ctx) => loadChats().filter(c => sameRepo(c.repo, ctx.query.path))
    .map(({ id, title, created, updated, perm, msgs }) => ({ id, title, created, updated, perm, turns: msgs.length / 2 })),
  'GET /api/claude/chat': async (ctx) => {
    const c = loadChats().find(c => c.id === ctx.query.id);
    if (!c) throw new Error('chat not found');
    return c;
  },
  'POST /api/claude/chat/delete': async (ctx) => {
    const list = loadChats(), n = list.length, out = list.filter(c => c.id !== ctx.body?.id);
    if (out.length !== n) saveChats(out);
    return { ok: true };
  },
  'POST /api/claude': async (ctx) => {
    const { path: repo, prompt, sessionId, allowEdit, perm, model, effort, noTools } = ctx.body || {};
    assertRepo(repo);
    if (!prompt) throw new Error('prompt required');
    if (procs.has(repo)) throw new Error('claude already running for this repo');
    const s0 = ctx.sse();
    // tap the events so the finished turn can be saved (one-shot noTools jobs such as commit messages are not chats)
    let reply = '', newId = '', err = '';
    const s = { send: e => {
      if (e.type === 'text') reply += (reply && !/\n$/.test(reply) ? '\n\n' : '') + e.text;
      else if (e.type === 'session') newId = e.id;
      else if (e.type === 'error') err = e.message;
      s0.send(e);
    }, end: () => s0.end() };
    const child = spawn(findClaude(), buildArgs({ sessionId, allowEdit, perm, model, effort, noTools: !!noTools }), { cwd: repo, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    child.stdin.on('error', () => {}); // child may exit before reading it all
    child.stdin.end(prompt);
    procs.set(repo, child);
    let finished = false;
    ctx.res.on('close', () => { if (!finished) child.kill(); });
    let buf = '';
    const feed = (line) => { if (line.trim()) for (const e of parseLine(line)) s.send(e); };
    child.stdout.on('data', d => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop();
      lines.forEach(feed);
    });
    child.stderr.on('data', d => s.send({ type: 'err', text: String(d) }));
    await new Promise(resolve => {
      child.on('error', e => { s.send({ type: 'error', message: e.message }); resolve(); });
      child.on('close', code => { feed(buf); s.send({ type: 'done', code }); resolve(); });
    });
    finished = true;
    procs.delete(repo);
    if (!noTools && (newId || sessionId)) {
      try { saveChats(recordTurn(loadChats(), { id: newId || sessionId, prevId: sessionId, repo, prompt, reply, err, perm: perm || (allowEdit ? 'edit' : 'read') })); }
      catch (e) { console.warn('chat history not saved:', e.message); }
    }
    s.end();
  },
  'POST /api/claude/stop': async (ctx) => {
    const child = procs.get(ctx.body?.path);
    if (child) child.kill();
    return { ok: true, stopped: !!child };
  },
};
