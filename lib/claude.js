import { spawn } from 'node:child_process';
import fs from 'node:fs';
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

export function buildArgs({ prompt, sessionId, allowEdit, model, effort, noTools }) {
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose'];
  // noTools: pure text answer, skip MCP startup and tools (much faster for one-shot jobs like commit messages)
  if (noTools) args.push('--strict-mcp-config', '--tools', '');
  else args.push('--allowedTools', READ_TOOLS + (allowEdit ? ' Edit Write' : ''));
  if (sessionId) args.push('--resume', sessionId);
  if (['haiku', 'sonnet', 'opus'].includes(model)) args.push('--model', model);
  if (['low', 'medium', 'high'].includes(effort)) args.push('--effort', effort);
  return args;
}

export const routes = {
  'POST /api/claude': async (ctx) => {
    const { path: repo, prompt, sessionId, allowEdit, model, effort, noTools } = ctx.body || {};
    assertRepo(repo);
    if (!prompt) throw new Error('prompt required');
    if (procs.has(repo)) throw new Error('claude already running for this repo');
    const s = ctx.sse();
    const child = spawn(findClaude(), buildArgs({ prompt, sessionId, allowEdit, model, effort, noTools: !!noTools }), { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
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
    s.end();
  },
  'POST /api/claude/stop': async (ctx) => {
    const child = procs.get(ctx.body?.path);
    if (child) child.kill();
    return { ok: true, stopped: !!child };
  },
};
