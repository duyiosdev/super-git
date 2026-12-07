import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sse } from './lib/core.js';
import { scan } from './lib/scan.js';
import { routes as gitRoutes } from './lib/gitroutes.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(root, 'public');
const port = +process.env.PORT || 4777;
// Token is kept between runs so the installed app (Edge PWA, opens "/" without ?t=) keeps working; the page stores it in localStorage
const home = process.env.MGC_HOME || path.join(os.homedir(), '.my-git-client'), tokenFile = path.join(home, 'token');
let token = ''; try { token = fs.readFileSync(tokenFile, 'utf8').trim(); } catch {}
if (!/^[0-9a-f]{32}$/.test(token)) { token = crypto.randomBytes(16).toString('hex'); fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(tokenFile, token); }
const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };

const routes = { ...gitRoutes };
const starters = [];
for (const m of ['remote', 'scheduler', 'claude', 'watch']) {
  try {
    const mod = await import(`./lib/${m}.js`);
    Object.assign(routes, mod.routes);
    if (mod.start) starters.push([m, mod.start]);
  } catch (e) { console.warn(`warn: lib/${m}.js not loaded: ${e.message}`); }
}

const json = (res, code, v) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
const readBody = req => new Promise((resolve, reject) => {
  let s = '';
  req.on('data', c => { s += c; if (s.length > 10e6) reject(new Error('body too large')); });
  req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch { reject(new Error('invalid JSON')); } });
  req.on('error', reject);
});

async function api(req, res, url) {
  if (!hosts.includes(req.headers.host)) return json(res, 403, { error: 'bad host' });
  if ((req.headers['x-token'] || url.searchParams.get('t')) !== token) return json(res, 401, { error: 'unauthorized' });
  const h = routes[`${req.method} ${url.pathname}`];
  if (!h) return json(res, 404, { error: 'not found' });
  try {
    const body = req.method === 'GET' ? {} : await readBody(req);
    const v = await h({ req, res, query: Object.fromEntries(url.searchParams), body, sse: () => sse(res) });
    if (v !== undefined && !res.headersSent) json(res, 200, v);
  } catch (e) {
    if (res.headersSent) { try { res.write(`data: ${JSON.stringify({ type: 'error', message: e.message })}\n\n`); } catch {} res.end(); }
    else json(res, 400, { error: e.message });
  }
}

function serveStatic(req, res, url) {
  let p;
  try { p = path.normalize(path.join(pub, decodeURIComponent(url.pathname))); } catch { return json(res, 400, { error: 'bad url' }); }
  if (p !== pub && !p.startsWith(pub + path.sep)) return json(res, 403, { error: 'forbidden' });
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  fs.readFile(p, (err, data) => {
    if (err) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) api(req, res, url);
  else serveStatic(req, res, url);
}).listen(port, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${port}/?t=${token}`);
  // Installed as an Edge app (Start menu shortcut exists): open that, it has a proper taskbar icon.
  // Otherwise open a normal Edge tab, so the address bar shows "Install Super Git"; fall back to the default browser.
  const u = `http://127.0.0.1:${port}/?t=${token}`, lnk = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Super Git.lnk');
  const cmd = fs.existsSync(lnk) ? `start "" "${lnk}"` : `start "" msedge "${u}" || start "" "${u}"`;
  if (process.env.MGC_OPEN) spawn('cmd', ['/c', cmd], { stdio: 'ignore', windowsVerbatimArguments: true }).unref();
  for (const [m, fn] of starters) try { fn(); } catch (e) { console.warn(m + ' start failed:', e.message); }
  scan().catch(e => console.warn('scan failed:', e.message));
});
