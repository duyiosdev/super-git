import { layout, rowSvg } from './graph.js';
const $ = s => document.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const h = (t, p, ...c) => {
  const e = document.createElement(t);
  for (const k in p || {}) { const v = p[k];
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (['value', 'checked', 'disabled', 'hidden'].includes(k)) e[k] = v;
    else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); }
  e.append(...c.flat(Infinity).filter(x => x != null && x !== false)); return e;
};
const put = (el, ...c) => el.replaceChildren(...c.flat(Infinity).filter(x => x != null && x !== false));
const TOKEN = new URLSearchParams(location.search).get('t') || localStorage.getItem('t') || '';
localStorage.setItem('t', TOKEN); if (location.search) history.replaceState(null, '', '/'); // installed app opens "/": token comes from localStorage
const HDR = { 'X-Token': TOKEN, 'Content-Type': 'application/json' };
async function api(method, url, body) {
  const r = await fetch(url, { method, headers: HDR, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
}
const q = o => new URLSearchParams(o).toString();
async function stream(url, body, onEv, signal) {
  const r = await fetch(url, { method: 'POST', headers: HDR, body: JSON.stringify(body), signal });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || r.status); }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    let i; while ((i = buf.indexOf('\n\n')) >= 0) {
      const blk = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const l of blk.split('\n')) if (l.startsWith('data:')) { try { onEv(JSON.parse(l.slice(5))); } catch {} }
    }
  }
}

// ---------- icons (inline SVG, 24px grid; "C cx cy r" = circle, "R x y w h rx" = rect, else path) ----------
const ICONS = {
  fetch: 'M12 13v8|m8 17 4 4 4-4|M20.88 18.09A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.29',
  pull: 'M12 17V3|m6 11 6 6 6-6|M19 21H5', push: 'm18 9-6-6-6 6|M12 3v14|M5 21h14',
  stash: 'R 2 3 20 5 1|M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8|M10 12h4',
  pop: 'R 2 3 20 5 1|M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8|M12 18v-6|m9 15 3-3 3 3',
  branch: 'M6 3v12|C 18 6 3|C 6 18 3|M18 9a9 9 0 0 1-9 9',
  plus: 'M12 5v14|M5 12h14', minus: 'M5 12h14', x: 'M18 6 6 18|m6 6 12 12', check: 'M20 6 9 17l-5-5',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z',
  clock: 'C 12 12 10|M12 6v6l4 2', search: 'C 11 11 8|m21 21-4.3-4.3', chevR: 'm9 18 6-6-6-6', chevD: 'm6 9 6 6 6-6',
  sun: 'C 12 12 4|M12 2v2|M12 20v2|m4.93 4.93 1.41 1.41|m17.66 17.66 1.41 1.41|M2 12h2|M20 12h2|m6.34 17.66-1.41 1.41|m19.07 4.93-1.41 1.41',
  moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
  spark: 'M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.5l-1.9-5.9L4 10.7l6.1-1.9z|M19 3v4|M21 5h-4',
  folder: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
  github: 'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4|M9 18c-4.51 2-5-2-7-2',
  server: 'R 2 2 20 8 2|R 2 14 20 8 2|M6 6h.01|M6 18h.01',
  refresh: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8|M21 3v5h-5|M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16|M8 16H3v5',
  history: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8|M3 3v5h5|M12 7v5l4 2',
  blame: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z|M14 2v4a2 2 0 0 0 2 2h4|M16 13H8|M16 17H8|M10 9H8',
  diff: 'M12 3v14|M5 10h14|M5 21h14', undo: 'M3 7v6h6|M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13',
  term: 'm4 17 6-6-6-6|M12 19h8', send: 'm22 2-7 20-4-9-9-4Z|M22 2 11 13', stop: 'R 6 6 12 12 2',
  lock: 'R 3 11 18 11 2|M7 11V7a5 5 0 0 1 10 0v4', commit: 'C 12 12 3|M3 12h6|M15 12h6',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4|m7 10 5 5 5-5|M12 15V3', alert: 'C 12 12 10|M12 8v4|M12 16h.01',
  copy: 'R 8 8 14 14 2|M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2', info: 'C 12 12 10|M12 16v-4|M12 8h.01',
  tag: 'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z|C 7.5 7.5 1',
  link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71|M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  open: 'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2',
  cherry: 'C 7 17 4|C 17 17 4|M7 13c0-5 3-9 9-11|M17 13c-1-4-1-7-1-11',
  reset: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8|M3 3v5h5', trash: 'M3 6h18|M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6|M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
  gear: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z|C 12 12 3',
  chev: 'm9 18 6-6-6-6', tree: 'M3 5h6|M9 12h6|M9 19h6|M5 5v14|M5 12h4|M5 19h4', list: 'M8 6h13|M8 12h13|M8 18h13|M3 6h.01|M3 12h.01|M3 18h.01',
  eyeoff: 'M9.88 9.88a3 3 0 1 0 4.24 4.24|M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68|M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61|M2 2l20 20',
};
function icon(n, cls = '') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + cls); s.setAttribute('aria-hidden', 'true');
  for (const seg of ICONS[n].split('|')) {
    const [t, ...v] = seg.split(' '), e = document.createElementNS(NS, t === 'C' ? 'circle' : t === 'R' ? 'rect' : 'path');
    if (t === 'C') ['cx', 'cy', 'r'].forEach((k, i) => e.setAttribute(k, v[i]));
    else if (t === 'R') ['x', 'y', 'width', 'height', 'rx'].forEach((k, i) => e.setAttribute(k, v[i]));
    else e.setAttribute('d', seg);
    s.append(e);
  }
  return s;
}
document.querySelectorAll('[data-i]').forEach(e => e.prepend(icon(e.dataset.i)));

// ---------- small UI helpers ----------
const lc = s => String(s || '').toLowerCase();
const same = (a, b) => !!a && !!b && lc(a) === lc(b);
const base = p => String(p).split(/[\\/]/).filter(Boolean).pop() || p;
const spin = () => h('span', { class: 'spin', 'aria-hidden': 'true' });
const press = fn => ({ tabindex: 0, onclick: fn, onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); fn(e); } } });
const ib = (ico, title, fn, cls = '') => h('button', { class: 'ib ' + cls, title, 'aria-label': title, onclick: e => { e.stopPropagation(); fn(e); } }, icon(ico));
const btn = (label, fn, o = {}) => h('button', { class: 'btn ' + (o.cls || ''), disabled: !!o.disabled, title: o.title, onclick: fn }, o.icon ? icon(o.icon) : null, label);
const empty = (ico, t, s) => h('div', { class: 'empty' }, icon(ico, 'big'), h('div', { class: 'e-t' }, t), s ? h('div', { class: 'e-s' }, s) : null);
const loading = t => h('div', { class: 'loading' }, spin(), t);
const hue = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
const avatar = (n, big) => h('span', { class: 'av' + (big ? ' big' : ''), style: `background:hsl(${hue(n)} 42% 46%)`, 'aria-hidden': 'true' }, (String(n || '?').trim()[0] || '?').toUpperCase());
const fullDate = d => new Date(d).toLocaleString();
function rel(d) {
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago'; if (s < 604800) return Math.floor(s / 86400) + 'd ago';
  return new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
function toast(msg, type = 'ok') {
  const t = h('div', { class: 'toast ' + type, role: type === 'err' ? 'alert' : 'status' },
    icon(type === 'err' ? 'alert' : type === 'ok' ? 'check' : 'info'), h('div', { class: 'tmsg' }, msg),
    h('button', { class: 'ib', 'aria-label': 'Dismiss', title: 'Dismiss', onclick: () => t.remove() }, icon('x')));
  $('#toasts').append(t); setTimeout(() => t.remove(), type === 'err' ? 8000 : 3500);
}
function logLine(t, cls = '') {
  const s = $('#logstrip'); s.append(h('div', { class: cls }, t));
  while (s.childElementCount > 1000) s.firstChild.remove();
  s.scrollTop = s.scrollHeight;
  if (!UI.log && !S.logUnread) { S.logUnread = true; renderLogHead(); }
}
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 'err'); logLine('Error: ' + e.message, 'err'); } };

// ---------- state + persisted layout ----------
const S = { cfg: { favorites: [], auto: {}, presets: [] }, repos: [], remote: [], remoteErrors: [], remoteRefreshing: false, scanning: false,
  auto: {}, filter: '', cur: null, status: null, branches: null, log: [], sel: 'wc', file: null, diff: '', msg: '', claudeOpen: false,
  sessions: {}, claude: { msgs: [], running: false, perm: 'read', prompt: '' }, cq: '', more: false, view: null, busy: {}, loading: false, msel: new Set(), anchor: null };
const UI = Object.assign({ side: 288, detail: 340, files: 360, log: false, collapsed: {} }, (() => { try { return JSON.parse(localStorage.getItem('mgc.ui')) || {}; } catch { return {}; } })());
const saveUI = () => { try { localStorage.setItem('mgc.ui', JSON.stringify(UI)); } catch {} };
const LIM = { side: [200, 560], detail: [140, 1200], files: [220, 800] }, DEF = { side: 288, detail: 340, files: 360 };
function applyLayout() { for (const k in LIM) { UI[k] = Math.max(LIM[k][0], Math.min(LIM[k][1], UI[k])); $('#app').style.setProperty('--' + k, UI[k] + 'px'); } }
function resizer(id, k, axis, sign) {
  const el = $('#' + id);
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('drag');
    const p0 = axis === 'x' ? e.clientX : e.clientY, v0 = UI[k];
    el.onpointermove = ev => { UI[k] = v0 + sign * ((axis === 'x' ? ev.clientX : ev.clientY) - p0); applyLayout(); };
    el.onpointerup = () => { el.onpointermove = el.onpointerup = null; el.classList.remove('drag'); saveUI(); };
  });
  el.addEventListener('dblclick', () => { UI[k] = DEF[k]; applyLayout(); saveUI(); });
  el.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); UI[k] += d * sign * 16; applyLayout(); saveUI(); } });
}
resizer('rz-side', 'side', 'x', 1); resizer('rz-list', 'detail', 'y', -1); resizer('rz-files', 'files', 'x', 1); applyLayout();

// ---------- sidebar ----------
const favSet = () => new Set((S.cfg.favorites || []).map(lc));
const branchOf = p => same(p, S.cur) ? S.status?.branch : S.auto[p]?.branch;
// several local repos with the same name: show parent folder (+ branch when known)
function suffix(r) {
  if ((S.nameCount[lc(r.name)] || 0) < 2) return '';
  const parts = r.path.split(/[\\/]/).filter(Boolean), br = branchOf(r.path);
  return (parts[parts.length - 2] || '') + (br ? ' · ' + br : '');
}
function repoRow(r, o) {
  const paths = o.paths || (o.path ? [o.path] : []), st = (o.path && S.auto[o.path]) || {}, fav = !!o.fav && favSet().has(lc(o.fav));
  const auto = S.cfg.auto?.[o.path] || {};
  const ctx = e => menu(e, (o.owner ? o.owner + '/' : '') + r.name, [
    o.path && { icon: 'open', label: 'Open', fn: () => openRepo(o.path) },
    o.path && { icon: 'folder', label: 'Show in Explorer', fn: reveal(o.path) },
    o.path && { icon: 'copy', label: 'Copy path', fn: copyText(o.path) },
    o.clone && { icon: 'download', label: 'Clone into ' + destFor(r.name), fn: () => cloneRepo(r) },
    '-',
    (r.cloneUrl || r.remoteUrl) && { icon: 'link', label: 'Copy remote URL', fn: copyText(r.cloneUrl || r.remoteUrl) },
    r.webUrl && { icon: 'link', label: 'Open on web', fn: () => window.open(r.webUrl, '_blank', 'noopener') },
    '-',
    o.path && paths.length === 1 && { icon: 'clock', label: 'Auto fetch/pull…', fn: () => autoPop(r.name, o.path, e.target.closest('.repo')) },
    o.fav && { icon: 'star', label: fav ? 'Remove from favorites' : 'Add to favorites', fn: () => toggleFav(o.fav) }]);
  return h('div', { class: 'repo' + (paths.some(p => same(p, S.cur)) ? ' sel' : '') + (o.dim ? ' dim' : ''), title: o.tip, role: 'listitem', oncontextmenu: ctx, ...(o.path ? press(() => openRepo(o.path)) : {}) },
    icon(o.ico || 'folder', 'ri'),
    h('span', { class: 'nm' }, o.owner ? h('span', { class: 'own' }, o.owner + '/') : null, r.name, o.suffix ? h('span', { class: 'sfx' }, o.suffix) : null),
    st.ahead ? h('span', { class: 'pill up', title: st.ahead + ' commit(s) to push' }, '↑' + st.ahead) : null,
    st.behind ? h('span', { class: 'pill down', title: st.behind + ' commit(s) to pull' }, '↓' + st.behind) : null,
    st.dirty ? h('span', { class: 'dot', title: 'Uncommitted changes' }) : null,
    paths.length > 1 ? h('button', { class: 'pill', title: 'Cloned ' + paths.length + ' times (click to choose):\n' + paths.join('\n'),
      onclick: e => { e.stopPropagation(); clonesMenu(r, paths, e.currentTarget); } }, paths.length + ' clones', icon('chevD')) : null,
    o.clone ? h('button', { class: 'btn xs act', title: 'Clone into ' + (S.cfg.cloneRoot || 'E:\\Workspaces'), onclick: e => { e.stopPropagation(); cloneRepo(r); } }, icon('download'), 'Clone') : null,
    o.path && paths.length === 1 ? ib('clock', 'Auto fetch/pull', e => autoPop(r.name, o.path, e.currentTarget), 'act' + (auto.fetch?.on || auto.pull?.on ? ' on' : '')) : null,
    o.fav ? ib('star', fav ? 'Remove from favorites' : 'Add to favorites', () => toggleFav(o.fav), 'act fav' + (fav ? ' on' : '')) : null);
}
function sec(id, title, n, body, action) {
  const open = !UI.collapsed[id], tog = () => { UI.collapsed[id] = open; saveUI(); renderSide(); };
  return h('div', { class: 'sec' + (open ? ' open' : '') },
    h('div', { class: 'sec-h', role: 'button', 'aria-expanded': String(open), ...press(tog) }, icon('chevR', 'chev'), h('span', {}, title), h('span', { class: 'count' }, n), h('span', { class: 'sp' }), action),
    open ? h('div', { class: 'sec-b', role: 'list' }, body) : null);
}
const srow = (t, cls = 'dim', ...pre) => h('div', { class: 'srow ' + cls }, pre, h('span', { class: 'nm' }, t));
function renderSide() {
  const f = lc(S.filter.trim()), m = r => !f || lc(r.name + ' ' + (r.owner || '') + ' ' + (r.path || '')).includes(f);
  S.nameCount = {}; S.repos.forEach(r => S.nameCount[lc(r.name)] = (S.nameCount[lc(r.name)] || 0) + 1);
  const localRow = r => repoRow(r, { path: r.path, fav: r.path, suffix: suffix(r), tip: r.path + (r.remoteUrl ? '\n' + r.remoteUrl : '') });
  const remoteRow = r => {
    const paths = r.localPaths || (r.localPath ? [r.localPath] : []);
    return repoRow(r, { owner: r.owner, paths, path: paths[0], dim: !paths.length, clone: !paths.length, ico: r.private ? 'lock' : r.provider === 'github' ? 'github' : 'server',
      fav: paths.length > 1 ? null : paths[0] || r.key, // a multi-clone row has no single target: star clones in Local
      tip: r.owner + '/' + r.name + (r.description ? '\n' + r.description : '') + (paths.length ? '\nCloned at:\n' + paths.join('\n') : '\nNot cloned') });
  };
  const favs = (S.cfg.favorites || []).map(e => {
    const l = S.repos.find(r => same(r.path, e)); if (l) return m(l) && localRow(l);
    const rr = S.remote.find(r => r.key === e); return rr && m(rr) && remoteRow(rr);
  }).filter(Boolean);
  const locals = S.repos.filter(m).map(localRow), none = f ? 'No matches' : 'No repositories';
  const refreshBtn = () => ib('refresh', 'Refresh remote repositories', refreshRemote, S.remoteRefreshing ? 'spinning' : '');
  const remSec = (id, title, p) => {
    const rows = S.remote.filter(r => r.provider === p && m(r)).sort((a, b) => lc(a.owner + '/' + a.name).localeCompare(lc(b.owner + '/' + b.name))).map(remoteRow);
    const errs = S.remoteErrors.filter(e => e.provider === p);
    return sec(id, title, rows.length, [
      errs.map(e => h('div', { class: 'srow err', role: 'alert', title: e.message }, icon('alert'), h('span', { class: 'nm' }, e.message), btn('Retry', refreshRemote, { cls: 'xs' }))),
      S.remoteRefreshing && !rows.length ? srow('Loading remote repositories…', '', spin()) : null,
      !rows.length && !S.remoteRefreshing && !errs.length ? srow(none) : null, rows], refreshBtn());
  };
  put($('#side-list'),
    sec('fav', 'Favorites', favs.length, favs.length ? favs : srow(f ? 'No matches' : 'Star a repository to pin it here')),
    sec('local', 'Local', locals.length, [S.scanning ? srow('Scanning drives…', '', spin()) : null, locals.length ? locals : S.scanning ? null : srow(none)],
      [ib('open', 'Open local repository…', e => openLocalPop(e.currentTarget)), ib('download', 'Clone from URL…', e => cloneUrlPop(e.currentTarget)),
        ib('refresh', 'Rescan local repositories', rescan, S.scanning ? 'spinning' : '')]),
    remSec('gh', 'GitHub', 'github'), remSec('bb', 'Bitbucket', 'bitbucket'));
}
const rescan = guard(async () => { await api('POST', '/api/repos/scan'); toast('Scanning for repositories…', 'info'); await loadRepos(); });
const refreshRemote = guard(async () => { await api('POST', '/api/remote-repos/refresh'); await loadRemote(); });
let favSeq = 0; // optimistic: quick successive toggles each send the latest list; only the newest reply is kept
const toggleFav = guard(async e => {
  const favs = S.cfg.favorites || [], on = favs.some(x => same(x, e)), n = ++favSeq;
  S.cfg.favorites = on ? favs.filter(x => !same(x, e)) : [...favs, e]; renderSide();
  const r = await api('PUT', '/api/config', { favorites: S.cfg.favorites });
  if (n === favSeq) { S.cfg = r; renderSide(); }
});
function openPop(anchor, ...kids) {
  const pop = $('#pop'), b = anchor.getBoundingClientRect(); put(pop, kids); pop.classList.remove('ctx'); pop.hidden = false;
  pop.style.left = Math.max(8, Math.min(b.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = Math.max(8, Math.min(b.bottom + 4, innerHeight - pop.offsetHeight - 8)) + 'px';
  pop.querySelector('input,button')?.focus();
}
const closePop = () => { $('#pop').hidden = true; $('#pop').classList.remove('ctx'); };
// right-click menu: items are {icon,label,fn,danger,disabled} or '-' (separator); falsy items are skipped
function menu(e, title, items) {
  e.preventDefault(); e.stopPropagation();
  const list = items.filter(Boolean).filter((x, i, a) => x !== '-' || (i > 0 && a[i - 1] !== '-' && i < a.length - 1));
  const pop = $('#pop');
  put(pop, title ? h('div', { class: 'pop-t', title }, title) : null, list.map(it => it === '-' ? h('div', { class: 'menu-sep', role: 'separator' })
    : h('button', { class: 'mi' + (it.danger ? ' danger' : ''), role: 'menuitem', disabled: !!it.disabled, onclick: () => { closePop(); it.fn(); } }, icon(it.icon || 'chevR'), h('span', {}, it.label))));
  pop.classList.add('ctx'); pop.hidden = false;
  pop.style.left = Math.max(8, Math.min(e.clientX, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.style.top = Math.max(8, Math.min(e.clientY, innerHeight - pop.offsetHeight - 8)) + 'px';
  pop.querySelector('.mi:not(:disabled)')?.focus();
}
const copyText = t => () => navigator.clipboard.writeText(t).then(() => toast('Copied to clipboard'), e => toast(e.message, 'err'));
const reveal = (p, file) => guard(() => api('POST', '/api/reveal', { path: p, file }));
const ask = (msg, fn) => () => { if (confirm(msg)) fn(); };
const pickFolder = async (title, start) => (await api('POST', '/api/pick-folder', { title, start })).path;
const urlName = u => String(u).replace(/[?#].*$/, '').replace(/[\\/]+$/, '').split(/[\\/:]/).pop().replace(/\.git$/i, '');
const destFor = n => (S.cfg.cloneRoot || 'E:\\Workspaces').replace(/[\\/]+$/, '') + '\\' + n;
function openLocalPop(anchor) {
  const inp = h('input', { type: 'text', class: 'txt', placeholder: 'D:\\path\\to\\repo', 'aria-label': 'Repository folder' });
  const go = guard(async () => {
    const p = inp.value.trim().replace(/^"|"$/g, ''); if (!p) throw new Error('Enter or browse to a folder');
    const r = await api('POST', '/api/repos/add', { path: p }); closePop(); await loadRepos(); openRepo(r.path); toast('Opened ' + r.name);
  });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  openPop(anchor, h('div', { class: 'pop-t' }, 'Open local repository'), h('div', { class: 'pop-row' }, inp,
    btn('Browse…', guard(async () => { const p = await pickFolder('Select a git repository folder'); if (p) { inp.value = p; go(); } }))),
    h('div', { class: 'hint' }, 'The folder must contain a .git directory. It stays in the Local list.'),
    h('div', { class: 'cb-row' }, h('span', { class: 'sp' }), btn('Cancel', closePop), btn('Open', go, { cls: 'pri', icon: 'open' })));
}
function cloneUrlPop(anchor) {
  let touched = false;
  const url = h('input', { type: 'text', class: 'txt', placeholder: 'https://github.com/owner/repo.git', 'aria-label': 'Repository URL' });
  const dest = h('input', { type: 'text', class: 'txt', 'aria-label': 'Destination folder', value: destFor('') });
  url.addEventListener('input', () => { if (!touched) dest.value = destFor(urlName(url.value)); });
  dest.addEventListener('input', () => touched = true);
  const go = () => {
    const u = url.value.trim(), d = dest.value.trim();
    if (!u || !urlName(u)) return toast('Enter a repository URL', 'err');
    closePop(); cloneFrom(u, d, urlName(u));
  };
  [url, dest].forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }));
  openPop(anchor, h('div', { class: 'pop-t' }, 'Clone repository'), h('label', { class: 'fld' }, 'URL', url),
    h('label', { class: 'fld' }, 'Into folder', h('div', { class: 'pop-row' }, dest, btn('Browse…', guard(async () => {
      const p = await pickFolder('Select the parent folder for the clone', S.cfg.cloneRoot); if (p) { dest.value = p.replace(/[\\/]+$/, '') + '\\' + (urlName(url.value) || ''); touched = true; }
    })))),
    h('div', { class: 'hint' }, 'Uses your saved Git credentials. The repo opens when the clone finishes.'),
    h('div', { class: 'cb-row' }, h('span', { class: 'sp' }), btn('Cancel', closePop), btn('Clone', go, { cls: 'pri', icon: 'download' })));
}
function settingsPop(anchor) {
  const inp = h('input', { type: 'text', class: 'txt', 'aria-label': 'Default folder', placeholder: 'E:\\Workspaces', value: S.cfg.cloneRoot || 'E:\\Workspaces' });
  const aliases = h('textarea', { class: 'txt', rows: 3, 'aria-label': 'Host aliases', placeholder: 'old-host.example.org -> git.example.com',
    value: Object.entries(S.cfg.hostAliases || {}).map(([k, v]) => k + ' -> ' + v).join('\n') });
  aliases.value = Object.entries(S.cfg.hostAliases || {}).map(([k, v]) => k + ' -> ' + v).join('\n');
  const save = guard(async () => {
    const p = inp.value.trim().replace(/^"|"$/g, ''); if (!p) throw new Error('Enter a folder path');
    const ha = {};
    for (const line of aliases.value.split('\n').map(l => l.trim()).filter(Boolean)) {
      const m = /^(\S+)\s*(?:->|=>|=)\s*(\S+)$/.exec(line); if (!m) throw new Error('Bad alias line: ' + line + ' (use: old-host -> new-host)');
      ha[m[1].toLowerCase()] = m[2].toLowerCase();
    }
    const changed = JSON.stringify(ha) !== JSON.stringify(S.cfg.hostAliases || {});
    S.cfg = await api('PUT', '/api/config', { cloneRoot: p, hostAliases: ha }); closePop(); toast('Settings saved'); renderSide();
    if (changed) { await rescan(); loadRemote(); }
  });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
  openPop(anchor, h('div', { class: 'pop-t' }, 'Settings'),
    h('label', { class: 'fld' }, 'Default folder (where new clones go)', h('div', { class: 'pop-row' }, inp,
      btn('Browse…', guard(async () => { const p = await pickFolder('Select the default folder', inp.value); if (p) inp.value = p; })))),
    h('label', { class: 'fld' }, 'Host aliases (one per line)', aliases),
    h('div', { class: 'hint' }, 'Maps an old git host to the current one so the same repo is matched. Format: old-host -> new-host.'),
    h('div', { class: 'cb-row' }, h('span', { class: 'sp' }), btn('Cancel', closePop), btn('Save', save, { cls: 'pri' })));
}
function clonesMenu(r, paths, anchor) {
  openPop(anchor, h('div', { class: 'pop-t' }, r.name + ' · ' + paths.length + ' local clones'), paths.map(p => {
    const l = S.repos.find(x => same(x.path, p)), br = branchOf(p);
    return h('button', { class: 'menu-i', onclick: () => { closePop(); openRepo(p); } }, h('span', {}, (l?.name || base(p)) + (br ? ' · ' + br : '')), h('span', { class: 'sfx' }, p));
  }));
}
function autoPop(name, path, anchor) {
  const a = S.cfg.auto[path] || {}, v = { fetch: { on: false, intervalMin: 10, ...a.fetch }, pull: { on: false, intervalMin: 30, ...a.pull } };
  const rowFor = n => h('label', { class: 'pop-row' }, h('input', { type: 'checkbox', checked: v[n].on, onchange: e => v[n].on = e.target.checked }),
    'Auto ' + n + ' every', h('input', { type: 'number', min: 1, value: v[n].intervalMin, 'aria-label': n + ' interval (minutes)', onchange: e => v[n].intervalMin = Math.max(1, +e.target.value || 1) }), 'min');
  openPop(anchor, h('div', { class: 'pop-t' }, 'Auto fetch/pull · ' + name), rowFor('fetch'), rowFor('pull'),
    h('div', { class: 'hint' }, 'Pull runs only when the tree is clean and fast-forward is possible.'),
    h('div', { class: 'cb-row' }, h('span', { class: 'sp' }), btn('Cancel', closePop), btn('Save', guard(async () => {
      S.cfg = await api('PUT', '/api/config', { auto: { ...S.cfg.auto, [path]: v } }); closePop(); toast('Auto settings saved for ' + name); renderSide();
    }), { cls: 'pri' })));
}
const cloneRepo = r => cloneFrom(r.cloneUrl, destFor(r.name), r.name);
const cloneFrom = guard(async (cloneUrl, dest, name) => {
  toast('Cloning ' + name + '…', 'info'); logLine('$ git clone ' + cloneUrl + ' ' + dest, 'cmd');
  let code = -1, last = '';
  S.busy.clone = true; renderLogHead();
  try {
    await stream('/api/clone', { cloneUrl, dest }, ev => {
      if (ev.type === 'out' || ev.type === 'err') { const t = ev.text.replace(/\r/g, '\n').trim(); if (t) { logLine(t, 'dim'); last = t.split('\n').pop(); } }
      else if (ev.type === 'error') { last = ev.message; logLine('Clone error: ' + ev.message, 'err'); }
      else if (ev.type === 'done') code = ev.code;
    });
  } finally { S.busy.clone = false; renderLogHead(); }
  if (code !== 0) throw new Error('Clone of ' + name + ' failed' + (last ? ': ' + last : ''));
  toast('Cloned ' + name + ' into ' + dest);
  await loadRepos(); await loadRemote();
  const l = S.repos.find(r => same(r.path, dest)); if (l) openRepo(l.path);
});

// ---------- toolbar ----------
function renderToolbar() {
  const b = S.branches, st = S.status, run = act => () => gitStream(act);
  const tb = (ico, label, fn, o = {}) => h('button', { class: 'tb' + (o.cls ? ' ' + o.cls : ''), title: o.title || label, disabled: o.disabled ?? !S.cur, onclick: fn },
    S.busy[o.busy] ? spin() : icon(ico), label ? h('span', { class: 'lbl' }, label) : null, o.badge ? h('span', { class: 'tb-badge' }, o.badge) : null);
  const checkout = guard(async e => {
    try { await api('POST', '/api/git/checkout', { path: S.cur, branch: e.target.value }); toast('Switched to ' + e.target.value); await refresh(); }
    finally { renderToolbar(); }
  });
  const light = document.documentElement.classList.contains('light');
  put($('#toolbar'),
    h('div', { class: 'tb-repo' }, h('div', { class: 'tb-name', title: S.cur || '' }, S.cur ? base(S.cur) : 'No repository'),
      b ? h('label', { class: 'branch-sel', title: 'Checkout branch' }, icon('branch'), h('select', { 'aria-label': 'Current branch', onchange: checkout },
        b.current ? null : h('option', { value: '', selected: true, disabled: true }, '(detached HEAD)'),
        h('optgroup', { label: 'Local' }, b.local.map(l => h('option', { value: l.name, selected: l.name === b.current }, l.name + (l.ahead ? ' ↑' + l.ahead : '') + (l.behind ? ' ↓' + l.behind : '')))),
        // remote-only branches: checking out "dev" makes git create a local branch tracking origin/dev
        (() => { const loc = new Set(b.local.map(l => l.name)), rem = (b.remote || []).filter(r => !loc.has(r.slice(r.indexOf('/') + 1)));
          return rem.length ? h('optgroup', { label: 'Remote' }, rem.map(r => h('option', { value: r.slice(r.indexOf('/') + 1), title: 'Creates a local branch tracking ' + r }, r))) : null; })()))
        : h('div', { class: 'tb-sub' }, S.cur ? 'Loading…' : 'Select a repository')),
    h('div', { class: 'grp' }, tb('fetch', 'Fetch', run('fetch'), { busy: 'fetch', title: 'Fetch all remotes' }),
      tb('pull', 'Pull', run('pull'), { busy: 'pull', badge: st?.behind, title: 'Pull (fast-forward only)' }),
      tb('push', 'Push', run('push'), { busy: 'push', badge: st?.ahead })),
    h('div', { class: 'grp' }, tb('stash', 'Stash', guard(async () => { await api('POST', '/api/git/stash/push', { path: S.cur }); toast('Changes stashed'); refresh(); })),
      tb('pop', 'Pop', guard(async () => { await api('POST', '/api/git/stash/pop', { path: S.cur }); toast('Stash popped'); refresh(); }), { title: 'Pop latest stash' })),
    h('div', { class: 'grp' }, tb('branch', 'Branch', guard(async () => {
      const name = prompt('New branch name'); if (!name) return;
      await api('POST', '/api/git/branch/create', { path: S.cur, name }); await api('POST', '/api/git/checkout', { path: S.cur, branch: name });
      toast('Created and switched to ' + name); refresh();
    }), { title: 'Create branch from HEAD and check it out' }),
      tb('folder', 'Explorer', reveal(S.cur), { title: 'Open the repository folder in File Explorer' })),
    h('span', { class: 'sp' }),
    tb(light ? 'moon' : 'sun', '', toggleTheme, { cls: 'solo ib', disabled: false, title: light ? 'Switch to dark theme' : 'Switch to light theme' }),
    tb('gear', '', e => settingsPop(e.currentTarget), { cls: 'solo ib', disabled: false, title: 'Settings' }),
    tb('spark', 'Claude', toggleClaude, { cls: 'solo' + (S.claudeOpen ? ' on' : ''), disabled: false, title: 'Claude assistant' }));
}
function toggleTheme() {
  const l = document.documentElement.classList.toggle('light');
  try { localStorage.theme = l ? 'light' : ''; } catch {}
  renderToolbar();
}
async function gitStream(act) {
  if (S.busy[act]) return;
  const p = S.cur, name = act[0].toUpperCase() + act.slice(1); let code = -1, last = '';
  S.busy[act] = true; renderToolbar(); renderLogHead(); logLine('$ git ' + act + '  (' + p + ')', 'cmd');
  try {
    await stream('/api/git/' + act, { path: p }, ev => {
      if (ev.text) { const t = ev.text.replace(/\r/g, '\n').trim(); if (t) { logLine(t, 'dim'); last = t.split('\n').pop(); } }
      if (ev.type === 'error') { last = ev.message; logLine(ev.message, 'err'); }
      if (ev.type === 'done') code = ev.code;
    });
  } catch (e) { last = e.message; }
  finally { S.busy[act] = false; renderToolbar(); renderLogHead(); }
  if (code === 0) toast(name + ' complete'); else { toast(name + ' failed' + (last ? ': ' + last : ''), 'err'); logLine(act + ' failed (code ' + code + ')', 'err'); }
  if (p === S.cur) refresh();
}

// ---------- commit list ----------
const matchC = c => { const f = S.cq.trim().toLowerCase(); return !f || (c.subject + ' ' + c.author + ' ' + c.hash + ' ' + c.refs.join(' ')).toLowerCase().includes(f); };
function refPill(x, locals) {
  let cls = 'remote', t = x, title = x;
  if (x.startsWith('HEAD -> ')) { cls = 'head'; t = x.slice(8); title = 'HEAD → ' + t + ' (current branch)'; }
  else if (x === 'HEAD') { cls = 'head'; title = 'Detached HEAD'; }
  else if (x.startsWith('tag: ')) { cls = 'tag'; t = x.slice(5); title = 'Tag ' + t; }
  else if (locals.has(x) || !x.includes('/')) { cls = 'local'; title = 'Local branch ' + x; }
  else title = 'Remote branch ' + x;
  return h('span', { class: 'ref ' + cls, title }, t);
}
function renderList() {
  const el = $('#list');
  $('#lcount').textContent = S.cur && S.log.length ? S.log.filter(matchC).length + ' of ' + S.log.length + (S.more ? '+' : '') + ' commits' : '';
  if (!S.cur) return put(el, empty('folder', 'No repository selected', 'Pick a repository from the sidebar, or press Ctrl+K to search.'));
  if (S.loading && !S.log.length) return put(el, loading('Loading history…'));
  const g = layout(S.log), n = (S.status?.files || []).length, locals = new Set((S.branches?.local || []).map(b => b.name));
  const wc = h('div', { class: 'row' + (S.sel === 'wc' ? ' sel' : ''), onclick: () => select('wc'), oncontextmenu: wcMenu },
    h('span', { class: 'wcg', style: `width:${g.width}px` }, icon('commit')),
    h('span', { class: 'sub' }, h('b', {}, 'Working copy'), h('span', { class: 'pill' + (n ? ' warn' : '') }, n ? n + ' change' + (n === 1 ? '' : 's') : 'clean')));
  put(el, wc, g.rows.filter(r => matchC(r.c)).map(r => h('div', { class: 'row' + (S.sel === r.c.hash ? ' sel' : ''), 'data-h': r.c.hash, onclick: () => select(r.c.hash),
    oncontextmenu: e => { if (S.sel !== r.c.hash) select(r.c.hash); commitMenu(e, r.c); } },
    rowSvg(r, g.width),
    h('span', { class: 'sub' }, r.c.refs.map(x => refPill(x, locals)), h('span', { class: 'subj', title: r.c.subject }, r.c.subject)),
    h('span', { class: 'au', title: r.c.author + ' <' + r.c.email + '>' }, avatar(r.c.author), h('span', {}, r.c.author)),
    h('span', { class: 'hs' }, r.c.hash.slice(0, 7)),
    h('span', { class: 'dt', title: fullDate(r.c.date) }, rel(r.c.date)))),
    S.more ? h('div', { class: 'more' }, btn('Load older commits', guard(loadMore))) : null,
    S.log.length && !g.rows.some(r => matchC(r.c)) ? empty('search', 'No matching commits', 'Try another filter.') : null);
}
// POST a git action for the current repo, toast, refresh
const gitAct = (url, body, msg) => guard(async () => { await api('POST', '/api/git/' + url, { path: S.cur, ...body }); toast(msg); await refresh(); });
function commitMenu(e, c) {
  const cur = S.branches?.current, sh = c.hash.slice(0, 7), on = cur || 'HEAD';
  const locals = new Set((S.branches?.local || []).map(b => b.name));
  const brs = c.refs.map(x => x.replace(/^HEAD -> /, '')).filter(x => locals.has(x) && x !== cur);
  const dirty = (S.status?.files || []).length > 0;
  menu(e, sh + ' · ' + c.subject, [
    ...brs.map(b => ({ icon: 'branch', label: 'Checkout ' + b, fn: gitAct('checkout', { branch: b }, 'Switched to ' + b) })),
    { icon: 'commit', label: 'Checkout this commit (detached HEAD)', fn: ask('Check out ' + sh + ' as a detached HEAD?', gitAct('checkout-commit', { hash: c.hash }, 'HEAD detached at ' + sh)) },
    { icon: 'branch', label: 'New branch here…', fn: guard(async () => {
      const n = prompt('Name of the new branch at ' + sh); if (!n) return;
      await api('POST', '/api/git/branch/create', { path: S.cur, name: n.trim(), from: c.hash });
      if (confirm('Branch ' + n + ' created. Check it out now?')) await api('POST', '/api/git/checkout', { path: S.cur, branch: n.trim() });
      toast('Branch ' + n + ' created'); await refresh();
    }) },
    { icon: 'tag', label: 'New tag here…', fn: guard(async () => { const n = prompt('Tag name for ' + sh); if (n) await gitAct('tag', { name: n.trim(), hash: c.hash }, 'Tagged ' + sh + ' as ' + n)(); }) },
    '-',
    { icon: 'cherry', label: 'Cherry-pick onto ' + on, disabled: c.parents.length > 1, fn: ask('Cherry-pick ' + sh + ' onto ' + on + '?', gitAct('cherry-pick', { hash: c.hash }, 'Cherry-picked ' + sh)) },
    { icon: 'undo', label: 'Revert this commit', disabled: c.parents.length > 1, fn: ask('Create a new commit that reverts ' + sh + '?', gitAct('revert', { hash: c.hash }, 'Reverted ' + sh)) },
    '-',
    { icon: 'reset', label: 'Reset ' + on + ' to here: soft (keep changes staged)', fn: ask('Soft reset ' + on + ' to ' + sh + '?', gitAct('reset', { hash: c.hash, mode: 'soft' }, 'Soft reset to ' + sh)) },
    { icon: 'reset', label: 'Reset ' + on + ' to here: mixed (keep changes unstaged)', fn: ask('Mixed reset ' + on + ' to ' + sh + '?', gitAct('reset', { hash: c.hash, mode: 'mixed' }, 'Mixed reset to ' + sh)) },
    { icon: 'alert', label: 'Reset ' + on + ' to here: hard (discard all changes)', danger: true,
      fn: ask('HARD reset ' + on + ' to ' + sh + '?\n\nAll uncommitted changes' + (dirty ? ' (you have some)' : '') + ' and commits after it on this branch will be lost.', gitAct('reset', { hash: c.hash, mode: 'hard' }, 'Hard reset to ' + sh)) },
    '-',
    ...brs.map(b => ({ icon: 'trash', label: 'Delete branch ' + b, danger: true, fn: ask('Delete local branch ' + b + '?', guard(async () => {
      try { await api('POST', '/api/git/branch/delete', { path: S.cur, name: b }); }
      catch (err) { if (!/not fully merged/i.test(err.message) || !confirm(b + ' is not fully merged. Delete anyway?')) throw err; await api('POST', '/api/git/branch/delete', { path: S.cur, name: b, force: true }); }
      toast('Deleted branch ' + b); await refresh();
    })) })),
    '-',
    { icon: 'copy', label: 'Copy hash', fn: copyText(c.hash) },
    { icon: 'copy', label: 'Copy short hash', fn: copyText(sh) },
    { icon: 'copy', label: 'Copy message', fn: copyText(c.subject) },
    '-',
    { icon: 'spark', label: 'Explain with Claude', fn: guard(async () => {
      await select(c.hash); if (!S.claudeOpen) toggleClaude();
      const p = (S.cfg.presets || []).find(x => /explain/i.test(x.name));
      S.claude.prompt = (p ? p.prompt : 'Explain this commit.') + '\n\n' + await commitText(); await runClaude(false);
    }) }]);
}
function wcMenu(e) {
  const sg = stagedOf(S.status), us = unstagedOf(S.status);
  menu(e, 'Working copy', [
    { icon: 'plus', label: 'Stage all changes', disabled: !us.length, fn: fileAct('stage', us.map(f => f.path)) },
    { icon: 'minus', label: 'Unstage all', disabled: !sg.length, fn: fileAct('unstage', sg.map(f => f.path)) },
    { icon: 'stash', label: 'Stash all changes', disabled: !sg.length && !us.length, fn: gitAct('stash/push', {}, 'Changes stashed') },
    '-',
    { icon: 'trash', label: 'Discard all unstaged changes…', danger: true, disabled: !us.length, fn: discard(us.map(f => f.path)) },
    '-',
    { icon: 'folder', label: 'Show in Explorer', fn: reveal(S.cur) }]);
}
async function loadMore() {
  const p = S.cur, more = await api('GET', '/api/git/log?' + q({ path: p, skip: S.log.length, limit: 200, all: 1 }));
  if (p !== S.cur) return; S.log = S.log.concat(more); S.more = more.length >= 200; renderList();
}

// ---------- detail ----------
const ST = { A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed', C: 'Copied', T: 'Type changed', U: 'Conflict', '?': 'Untracked' };
const stagedOf = s => (s?.files || []).filter(f => f.x !== ' ' && f.x !== '?' && f.x !== '.');
const unstagedOf = s => (s?.files || []).filter(f => (f.y !== ' ' && f.y !== '.') || f.x === '?');
async function select(sel) {
  S.sel = sel; S.file = null; S.diff = ''; S.detail = null; S.view = null; S.msel = new Set();
  renderList(); renderDetail();
  if (sel !== 'wc') { const d = await api('GET', '/api/git/commit?' + q({ path: S.cur, hash: sel })).catch(e => (toast(e.message, 'err'), null)); if (S.sel !== sel) return; S.detail = d; }
  renderDetail();
}
async function showDiff(file, staged) {
  S.file = file + (staged ? '#s' : ''); S.view = null; S.diff = null; renderDetail();
  const p = S.sel === 'wc' ? { path: S.cur, file, staged: staged ? 1 : 0 } : { path: S.cur, hash: S.sel, file };
  let t;
  try { t = (await api('GET', '/api/git/diff?' + q(p))).text; }
  catch (e) { if (S.file === file + (staged ? '#s' : '')) { S.file = null; renderDetail(); } throw e; }
  if (S.file === file + (staged ? '#s' : '') && !S.view) { S.diff = t; renderDetail(); }
}
const showView = guard(async (type, file) => {
  const p = S.cur, hh = S.sel !== 'wc' ? S.sel : '';
  const data = type === 'blame' ? (await api('GET', '/api/git/blame?' + q({ path: p, file, hash: hh }))).rows : await api('GET', '/api/git/filelog?' + q({ path: p, file }));
  if (p !== S.cur) return;
  S.view = { type, file, data }; if (!S.file || S.file.replace(/#s$/, '') !== file) S.file = file; renderDetail();
});
const fileAct = (act, files) => guard(async () => { await api('POST', '/api/git/' + act, { path: S.cur, files }); S.diff = ''; S.file = null; S.msel = new Set(); await refresh(); });
const discard = files => ask((files.length === 1 ? 'Discard changes to ' + files[0] : 'Discard changes to ' + files.length + ' files') + '?\n\nThis cannot be undone.', fileAct('discard', files));
// click = select + diff, Ctrl+click = toggle, Shift+click = range within the same group
function clickFile(e, id, group, path, staged) {
  if (e.ctrlKey || e.metaKey) { S.msel.has(id) ? S.msel.delete(id) : S.msel.add(id); S.anchor = id; return renderDetail(); }
  if (e.shiftKey && group.includes(S.anchor)) {
    const [a, b] = [group.indexOf(S.anchor), group.indexOf(id)].sort((x, y) => x - y);
    S.msel = new Set(group.slice(a, b + 1)); return renderDetail();
  }
  S.msel = new Set([id]); S.anchor = id;
  showDiff(path, staged).catch(err => toast(err.message, 'err'));
}
function fileMenu(e, files, kind) {
  const one = files.length === 1, f = files[0], full = p => S.cur.replace(/[\\/]+$/, '') + '\\' + p.replace(/\//g, '\\');
  const untracked = kind === 'changes' && one && unstagedOf(S.status).find(x => x.path === f)?.x === '?';
  menu(e, one ? f : files.length + ' files selected', [
    kind === 'changes' && { icon: 'plus', label: 'Stage' + (one ? '' : ' ' + files.length + ' files'), fn: fileAct('stage', files) },
    kind === 'staged' && { icon: 'minus', label: 'Unstage' + (one ? '' : ' ' + files.length + ' files'), fn: fileAct('unstage', files) },
    kind === 'changes' && { icon: 'trash', label: 'Discard changes…', danger: true, fn: discard(files) },
    '-',
    kind === 'changes' && { icon: 'eyeoff', label: 'Add to .gitignore', fn: fileAct('ignore', files) },
    '-',
    one && { icon: 'folder', label: 'Show in Explorer', fn: reveal(S.cur, f) },
    { icon: 'copy', label: one ? 'Copy path' : 'Copy paths', fn: copyText(files.join('\n')) },
    { icon: 'copy', label: one ? 'Copy full path' : 'Copy full paths', fn: copyText(files.map(full).join('\n')) },
    '-',
    one && !untracked && { icon: 'history', label: 'File history', fn: () => showView('history', f) },
    one && !untracked && { icon: 'blame', label: kind === 'commit' ? 'Blame at this commit' : 'Blame', fn: () => showView('blame', f) }]);
}
function fileRow(path, st, staged, acts, group = [], kind = 'commit', depth = -1) {
  const id = path + (staged ? '#s' : ''), i = path.lastIndexOf('/'), c = { '?': 'A', T: 'M', C: 'R' }[st] || st, sel = S.file === id || S.msel.has(id);
  const ctx = e => {
    if (!S.msel.has(id)) { S.msel = new Set([id]); S.anchor = id; renderDetail(); }
    fileMenu(e, [...S.msel].filter(x => x.endsWith('#s') === staged).map(x => x.replace(/#s$/, '')), kind);
  };
  return h('div', { class: 'file' + (sel ? ' sel' : '') + (S.msel.has(id) && S.msel.size > 1 ? ' multi' : ''), style: depth >= 0 ? `padding-left:${30 + depth * 14}px` : null, title: path + ' · ' + (ST[st] || st), tabindex: 0, role: 'option', 'aria-selected': String(sel),
      onclick: e => clickFile(e, id, group, path, staged), oncontextmenu: ctx,
      onkeydown: e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); clickFile(e, id, group, path, staged); } } },
    h('span', { class: 'st st-' + c, 'aria-label': ST[st] || st }, st), h('span', { class: 'fn' }, path.slice(i + 1)), h('span', { class: 'fd' }, i > 0 && depth < 0 ? path.slice(0, i) : ''), h('span', { class: 'acts' }, acts));
}
// Folder tree for a file list (folders first, single-child folder chains merged like "src/lib").
// Returns files in display order (for Shift+click ranges) and a render(rowFn) that emits folder + file rows.
function fileTree(files, kind) {
  const root = { dirs: new Map(), files: [] };
  for (const f of files) {
    let n = root; const parts = f.path.split('/'); parts.pop();
    for (const d of parts) { if (!n.dirs.has(d)) n.dirs.set(d, { dirs: new Map(), files: [] }); n = n.dirs.get(d); }
    n.files.push(f);
  }
  const merge = (name, n) => { while (n.dirs.size === 1 && !n.files.length) { const [[k, c]] = n.dirs; name += '/' + k; n = c; } return [name, n]; };
  const all = n => [...n.files, ...[...n.dirs.values()].flatMap(all)];
  const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  const order = [];
  (function walk(n) { [...n.dirs].sort(([a], [b]) => byName(a, b)).forEach(([k, c]) => walk(merge(k, c)[1])); n.files.sort((a, b) => byName(a.path, b.path)).forEach(f => order.push(f)); })(root);
  const render = (row, dirActs) => (function emit(n, depth, prefix) {
    return [[...n.dirs].sort(([a], [b]) => byName(a, b)).map(([k, c]) => {
      const [name, m] = merge(k, c), full = prefix + name, key = kind + ':' + full, open = !UI.collapsed[key], inside = all(m);
      const toggle = () => { if (open) UI.collapsed[key] = 1; else delete UI.collapsed[key]; saveUI(); renderDetail(); };
      return [h('div', { class: 'file dir', style: `padding-left:${12 + depth * 14}px`, title: full, tabindex: 0, role: 'treeitem', 'aria-expanded': String(open),
          onclick: toggle, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } } },
        icon('chev', open ? 'open' : ''), icon('folder'), h('span', { class: 'fn' }, name), h('span', { class: 'count' }, inside.length), h('span', { class: 'sp' }),
        h('span', { class: 'acts', onclick: e => e.stopPropagation() }, dirActs?.(inside.map(f => f.path)))),
        open ? emit(m, depth + 1, full + '/') : null];
    }), n.files.sort((a, b) => byName(a.path, b.path)).map(f => row(f, depth))];
  })(root, 0, '');
  return { order, render };
}
const treeBtn = () => ib(UI.tree ? 'list' : 'tree', UI.tree ? 'Show as list' : 'Show as folder tree', () => { UI.tree = !UI.tree; saveUI(); renderDetail(); });
let doCommit = () => {};
function wcPane() {
  const sg = stagedOf(S.status), us = unstagedOf(S.status);
  const ta = h('textarea', { placeholder: 'Commit message (first line = summary)', 'aria-label': 'Commit message', value: S.msg, oninput: e => S.msg = e.target.value });
  doCommit = amend => guard(async () => {
    if (!S.msg.trim() && !amend) throw new Error('Enter a commit message first');
    await api('POST', '/api/git/commit', { path: S.cur, message: S.msg, amend }); S.msg = ''; toast(amend ? 'Last commit amended' : 'Committed'); await refresh();
  })();
  const head = (t, n, ...b) => h('div', { class: 'grp-h' }, h('span', {}, t), h('span', { class: 'count' }, n), h('span', { class: 'sp' }), b);
  const ts = fileTree(sg, 'staged'), tu = fileTree(us, 'changes'), osg = UI.tree ? ts.order : sg, ous = UI.tree ? tu.order : us;
  const gs = osg.map(f => f.path + '#s'), gu = ous.map(f => f.path), valid = new Set([...gs, ...gu]);
  S.msel = new Set([...S.msel].filter(x => valid.has(x)));
  const pick = (ids, staged) => ids.filter(x => S.msel.has(x)).map(x => x.replace(/#s$/, '')), selS = pick(gs), selU = pick(gu);
  return [h('div', { class: 'scroll', role: 'listbox', 'aria-multiselectable': 'true' },
    !S.status ? loading('Loading status…') : !sg.length && !us.length ? empty('check', 'Working tree clean', 'No local changes to commit.') : [
      head('Staged', sg.length, treeBtn(), sg.length ? btn(selS.length > 1 ? 'Unstage ' + selS.length : 'Unstage all', fileAct('unstage', selS.length > 1 ? selS : sg.map(f => f.path)), { cls: 'xs' }) : null),
      (() => { const row = (f, d) => fileRow(f.path, f.x, true, ib('minus', 'Unstage', fileAct('unstage', [f.path])), gs, 'staged', d);
        return UI.tree ? ts.render(row, ps => ib('minus', 'Unstage folder', fileAct('unstage', ps))) : sg.map(f => row(f)); })(),
      head('Changes', us.length,
        us.length ? btn(selU.length > 1 ? 'Discard ' + selU.length : 'Discard all', discard(selU.length > 1 ? selU : us.map(f => f.path)), { cls: 'xs danger', title: 'Discard unstaged changes (cannot be undone)' }) : null,
        us.length ? btn(selU.length > 1 ? 'Stage ' + selU.length : 'Stage all', fileAct('stage', selU.length > 1 ? selU : us.map(f => f.path)), { cls: 'xs' }) : null),
      (() => { const row = (f, d) => fileRow(f.path, f.x === '?' ? '?' : f.y, false, [
          ib('undo', 'Discard changes', discard([f.path])),
          ib('plus', 'Stage', fileAct('stage', [f.path]))], gu, 'changes', d);
        return UI.tree ? tu.render(row, ps => [ib('undo', 'Discard folder changes', discard(ps)), ib('plus', 'Stage folder', fileAct('stage', ps))]) : us.map(f => row(f)); })(),
      h('div', { class: 'hint pad' }, 'Ctrl/Shift+click to select several files · right-click for more')]),
    h('div', { class: 'commitbox' }, ta, h('div', { class: 'cb-row' }, h('span', { class: 'hint' }, 'Ctrl+Enter to commit'), h('span', { class: 'sp' }),
      btn(S.busy.gen ? 'Writing…' : 'Generate', genMsg, { icon: 'spark', disabled: S.busy.gen || (!sg.length && !us.length), title: 'Let Claude (Haiku) write the commit message from your changes (staged, or all changes if nothing is staged)' }),
      btn(S.status?.branch ? 'Commit to ' + S.status.branch : 'Commit', () => doCommit(false), { cls: 'pri', icon: 'check', disabled: !sg.length })))];
}
// Claude Haiku (low effort, no MCP/tools: ~6s) writes a commit message from staged changes, or all changes when nothing is staged
const commitCtx = async (path, staged) => (await api('GET', '/api/git/commit-context?' + q({ path, staged: staged ? 1 : 0 }))).text;
const genMsg = guard(async () => {
  const p = S.cur, staged = stagedOf(S.status).length > 0;
  S.busy.gen = true; renderDetail();
  try {
    // One call, no tools: the server builds a bounded context (log + full stat + filtered, capped diff)
    const prompt = 'Write a git commit message for the ' + (staged ? 'staged' : 'working-tree') + ' changes below: a concise imperative summary line (max 72 chars), then a blank line and a short bullet list only if the change needs it. Base it on the whole stat, not only the diff excerpt. Output ONLY the commit message, no quotes or code fences.\n\n' + await commitCtx(p, staged);
    let text = '', err = '';
    await stream('/api/claude', { path: p, prompt, model: 'haiku', effort: 'low', noTools: true }, ev => {
      if (ev.type === 'text') text += ev.text; else if (ev.type === 'error') err = ev.message;
    });
    if (!text.trim()) throw new Error(err || 'Claude returned no message');
    if (p === S.cur) { S.msg = text.trim().replace(/^```\w*\n?|\n?```$/g, '').replace(/^Co-Authored-By:.*$/gim, '').trim(); toast('Commit message generated' + (staged ? '' : ' (from unstaged changes, stage them before committing)')); }
  } finally { S.busy.gen = false; if (p === S.cur && S.sel === 'wc') renderDetail(); }
});
function commitPane(d) {
  const [subj, ...rest] = d.message.split('\n'), body = rest.join('\n').trim(), parents = S.log.find(c => c.hash === d.hash)?.parents || [];
  const copy = () => navigator.clipboard.writeText(d.hash).then(() => toast('Copied ' + d.hash.slice(0, 10)), e => toast(e.message, 'err'));
  return h('div', { class: 'scroll' },
    h('div', { class: 'card' }, h('div', { class: 'c-subj' }, subj), body ? h('div', { class: 'c-body' }, body) : null,
      h('div', { class: 'c-meta' }, avatar(d.author, true), h('div', {}, h('div', { title: d.email }, d.author), h('div', { class: 'dim', title: rel(d.date) }, fullDate(d.date))),
        h('span', { class: 'sp' }), h('button', { class: 'hash', title: 'Copy full hash', onclick: copy }, icon('copy'), d.hash.slice(0, 10))),
      parents.length ? h('div', { class: 'c-par' }, parents.length > 1 ? 'Parents' : 'Parent', parents.map(p => h('a', { class: 'hl', href: '#', onclick: e => { e.preventDefault(); selectAndKeep(p); } }, p.slice(0, 7)))) : null),
    h('div', { class: 'grp-h' }, h('span', {}, 'Changed files'), h('span', { class: 'count' }, d.files.length)),
    d.files.map(f => fileRow(f.path, f.status[0], false, f.status[0] === 'D' ? null : [
      ib('history', 'File history', () => showView('history', f.path)), ib('blame', 'Blame at this commit', () => showView('blame', f.path))], d.files.map(x => x.path), 'commit')));
}
function diffView(t) {
  if (t == null) return loading('Loading diff…');
  if (!t) return empty('check', 'No textual changes', 'Binary file or mode change only.');
  const lines = t.split('\n'), out = []; let o = 0, n = 0, inHunk = false, m;
  if (lines.at(-1) === '') lines.pop();
  const dl = (c, a, b, sg, tx) => h('div', { class: 'dl ' + c }, h('span', { class: 'ln' }, a), h('span', { class: 'ln' }, b), h('span', { class: 'sg' }, sg), h('span', { class: 'tx' }, tx));
  for (const l of lines.slice(0, 5000)) {
    if ((m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(l))) { inHunk = true; o = +m[1]; n = +m[2]; out.push(h('div', { class: 'dl hunk' }, h('span', { class: 'tx' }, l))); }
    else if (!inHunk) { if (!/^(diff |index |--- |\+\+\+ )/.test(l)) out.push(h('div', { class: 'dl meta' }, h('span', { class: 'tx' }, l))); }
    else if (l[0] === '+') out.push(dl('add', '', n++, '+', l.slice(1)));
    else if (l[0] === '-') out.push(dl('del', o++, '', '-', l.slice(1)));
    else if (l[0] === ' ') out.push(dl('', o++, n++, '', l.slice(1)));
    else out.push(h('div', { class: 'dl meta' }, h('span', { class: 'tx' }, l)));
  }
  if (lines.length > 5000) out.push(h('div', { class: 'dl meta' }, h('span', { class: 'tx' }, '… diff truncated (' + lines.length + ' lines)')));
  return h('div', { class: 'diff' }, out);
}
function blameView(rows) {
  return h('div', { class: 'blame' }, rows.map((r, i) => {
    const first = i === 0 || rows[i - 1].hash !== r.hash, unc = /^0+$/.test(r.hash || '');
    return h('div', { class: 'bl' + (first ? ' first' : '') },
      h('span', { class: 'bh' }, first ? [unc ? h('span', {}, 'uncommitted') : h('a', { class: 'hl', href: '#', title: r.hash, onclick: e => { e.preventDefault(); selectAndKeep(r.hash); } }, r.hash.slice(0, 7)),
        h('span', { class: 'ba' }, r.author), h('span', {}, r.time ? rel(r.time) : '')] : null),
      h('span', { class: 'ln' }, i + 1), h('span', { class: 'tx' }, r.text));
  }));
}
const histView = V => V.data.length ? V.data.map(c => h('div', { class: 'hist', ...press(() => selectAndKeep(c.hash, V.file)) },
  h('span', { class: 'hs' }, c.hash.slice(0, 7)), h('span', { class: 'subj', style: 'flex:1' }, c.subject), h('span', { class: 'au' }, avatar(c.author), h('span', {}, c.author)), h('span', { class: 'dt', title: fullDate(c.date) }, rel(c.date))))
  : empty('history', 'No history', 'This file has no committed history.');
function renderDetail() {
  if (!S.cur) { put($('#files')); put($('#diffpane'), empty('commit', 'Nothing selected')); return; }
  put($('#files'), S.sel === 'wc' ? wcPane() : S.detail ? commitPane(S.detail) : loading('Loading commit…'));
  const V = S.view, el = $('#diffpane');
  if (!S.file && !V) return put(el, empty('diff', 'No file selected', 'Select a file to see its changes. j / k move through commits.'));
  const file = V?.file || S.file.replace(/#s$/, ''), staged = !!S.file?.endsWith('#s'), cur = V?.type || 'diff';
  const tab = (t, ico, fn) => h('button', { class: 'tab' + (cur === t ? ' on' : ''), role: 'tab', 'aria-selected': String(cur === t), onclick: fn }, icon(ico), t[0].toUpperCase() + t.slice(1));
  put(el, h('div', { class: 'dhead' }, h('span', { class: 'dpath', title: file }, file), staged ? h('span', { class: 'pill down' }, 'staged') : null, h('span', { class: 'sp' }),
    h('div', { class: 'tabs', role: 'tablist' }, tab('diff', 'diff', () => showDiff(file, staged).catch(e => toast(e.message, 'err'))),
      tab('blame', 'blame', () => showView('blame', file)), tab('history', 'history', () => showView('history', file)))),
    h('div', { class: 'dbody' }, !V ? diffView(S.diff) : V.type === 'blame' ? blameView(V.data) : histView(V)));
}
// jump to a commit from blame/history; show that commit's diff of the file when known
async function selectAndKeep(hash, file) {
  await select(hash);
  $('#list [data-h="' + hash + '"]')?.scrollIntoView({ block: 'nearest' });
  if (file) showDiff(file, false).catch(e => toast(e.message, 'err'));
}

// ---------- output log ----------
function renderLogHead() {
  $('#logpane').classList.toggle('open', UI.log);
  $('#loghead').setAttribute('aria-expanded', String(UI.log));
  put($('#loghead'), icon('term'), h('span', {}, 'Output'), S.logUnread && !UI.log ? h('span', { class: 'dot acc', title: 'New output' }) : null, h('span', { class: 'sp' }),
    Object.values(S.busy).some(Boolean) ? [spin(), h('span', { class: 'dim' }, 'Running…')] : null, icon(UI.log ? 'chevD' : 'chevR'));
}
$('#loghead').addEventListener('click', () => { UI.log = !UI.log; S.logUnread = false; saveUI(); renderLogHead(); const s = $('#logstrip'); s.scrollTop = s.scrollHeight; });

// ---------- claude ----------
const toggleClaude = () => { S.claudeOpen = !S.claudeOpen; $('#app').classList.toggle('claude-open', S.claudeOpen); renderToolbar(); if (S.claudeOpen) { renderClaude(); $('#cprompt')?.focus(); } };
async function stagedDiff() {
  const fs = stagedOf(S.status).slice(0, 15);
  return (await Promise.all(fs.map(f => api('GET', '/api/git/diff?' + q({ path: S.cur, file: f.path, staged: 1 })).then(d => d.text)))).join('\n');
}
async function commitText() {
  if (S.sel === 'wc' || !S.detail) throw new Error('Select a commit first');
  const d = S.detail, diffs = await Promise.all(d.files.slice(0, 10).map(f => api('GET', '/api/git/diff?' + q({ path: S.cur, hash: d.hash, file: f.path })).then(x => x.text)));
  return 'Commit ' + d.hash + '\n' + d.message + '\n\n' + diffs.join('\n');
}
const clip = t => t.length > 600 ? t.slice(0, 600) + '\n… (+' + (t.length - 600) + ' chars)' : t;
// Small markdown renderer for Claude replies; builds DOM nodes (text is never parsed as HTML).
function mdInline(s) {
  const out = [], re = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*([^*\s][\s\S]*?)\*|(?<![\w])_([^_\s][\s\S]*?)_(?![\w])|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
  let i = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push(s.slice(i, m.index));
    if (m[1]) out.push(h('code', {}, m[2].replace(/^ (.*) $/, '$1')));
    else if (m[3] || m[4]) out.push(h('b', {}, mdInline(m[3] || m[4])));
    else if (m[5]) out.push(h('s', {}, mdInline(m[5])));
    else if (m[6] || m[7]) out.push(h('i', {}, mdInline(m[6] || m[7])));
    else { const u = m[9] || m[10]; out.push(/^https?:\/\//i.test(u) ? h('a', { href: u, target: '_blank', rel: 'noopener' }, m[8] ? mdInline(m[8]) : u) : m[0]); }
    i = re.lastIndex;
  }
  if (i < s.length) out.push(s.slice(i));
  return out;
}
function md(text) {
  const L = String(text).replace(/\r/g, '').split('\n'), out = [];
  const isList = l => /^\s*([-*+]|\d+[.)])\s+/.test(l), isTable = (a, b) => /\|/.test(a) && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(b || '');
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const special = (l, n) => /^\s*(```|~~~)/.test(l) || /^#{1,6}\s/.test(l) || /^\s*>/.test(l) || isList(l) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l) || isTable(l, n);
  for (let i = 0; i < L.length;) {
    const l = L[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = l.match(/^\s*(```|~~~)\s*([\w+-]*)/))) {
      const code = []; i++;
      while (i < L.length && !L[i].trim().startsWith(m[1])) code.push(L[i++]);
      i++; out.push(h('pre', { 'data-lang': m[2] || null }, h('code', {}, code.join('\n')))); continue;
    }
    if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) { out.push(h('h' + Math.min(6, m[1].length + 2), {}, mdInline(m[2]))); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push(h('hr')); i++; continue; }
    if (isTable(l, L[i + 1])) {
      const head = cells(l), rows = []; i += 2;
      while (i < L.length && /\|/.test(L[i]) && L[i].trim()) rows.push(cells(L[i++]));
      out.push(h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, head.map(c => h('th', {}, mdInline(c))))),
        h('tbody', {}, rows.map(r => h('tr', {}, head.map((_, k) => h('td', {}, mdInline(r[k] || '')))))))));
      continue;
    }
    if (/^\s*>/.test(l)) {
      const q = []; while (i < L.length && /^\s*>/.test(L[i])) q.push(L[i++].replace(/^\s*>\s?/, ''));
      out.push(h('blockquote', {}, md(q.join('\n')))); continue;
    }
    if (isList(l)) {
      // nested lists: items indented deeper than the first item belong to the previous item
      const ind = l.match(/^\s*/)[0].length, ordered = /^\s*\d/.test(l), items = [];
      while (i < L.length) {
        const x = L[i], xi = x.match(/^\s*/)[0].length;
        if (!x.trim()) { if (i + 1 < L.length && (L[i + 1].match(/^\s*/)[0].length > ind || isList(L[i + 1]))) { i++; continue; } break; }
        if (xi === ind && isList(x)) {
          if (/^\s*\d/.test(x) !== ordered) break; // a numbered list right after a bullet list (or the reverse) is a new list
          items.push([x.replace(/^\s*([-*+]|\d+[.)])\s+/, '')]);
        } else if (xi > ind && items.length) items.at(-1).push(x.slice(Math.min(xi, ind + 2)));
        else if (xi > ind || !special(x)) { if (!items.length) break; items.at(-1)[0] += '\n' + x.trim(); }
        else break;
        i++;
      }
      const start = ordered ? parseInt(l.trim()) : null;
      out.push(h(ordered ? 'ol' : 'ul', { start: start && start !== 1 ? start : null }, items.map(([first, ...rest]) => {
        const t = first.match(/^\[([ xX])\]\s+(.*)$/s);
        return h('li', {}, t ? [h('input', { type: 'checkbox', checked: t[1] !== ' ', disabled: true }), ' '] : null, mdInline(t ? t[2] : first), rest.length ? md(rest.join('\n')) : null);
      })));
      continue;
    }
    const p = [l]; i++;
    while (i < L.length && L[i].trim() && !special(L[i], L[i + 1])) p.push(L[i++]);
    out.push(h('p', {}, p.map((x, k) => [k ? h('br') : null, mdInline(x.trim())])));
  }
  return out;
}
const typing =() => h('span', { class: 'typing', 'aria-label': 'Claude is responding' }, h('i'), h('i'), h('i'));
function renderClaude() {
  const C = S.claude, ta = h('textarea', { id: 'cprompt', placeholder: 'Ask Claude about this repository…  (Ctrl+Enter to send)', 'aria-label': 'Prompt', value: C.prompt, oninput: e => C.prompt = e.target.value });
  const add = fn => guard(async () => { C.prompt += (C.prompt ? '\n\n' : '') + await fn(); ta.value = C.prompt; ta.focus(); });
  const preset = p => guard(async () => {
    let extra = '', fill = false;
    if (/commit.?message/i.test(p.name)) { fill = true; if (!stagedOf(S.status).length) throw new Error('Nothing staged'); extra = await commitCtx(S.cur, true); }
    else if (/explain/i.test(p.name)) extra = await commitText();
    else if (/review/i.test(p.name)) extra = S.diff || '';
    C.prompt = p.prompt + (extra ? '\n\n' + extra : ''); await runClaude(fill);
  });
  const last = C.msgs.length - 1;
  put($('#claude'),
    h('div', { class: 'cl-head' }, icon('spark'), h('b', {}, 'Claude'), h('span', { class: 'chip', title: S.cur || '' }, S.cur ? base(S.cur) : 'no repository'), h('span', { class: 'sp' }),
      ib('history', 'Chat history (resume a session)', e => chatsPop(e.currentTarget)),
      ib('plus', 'New session', () => { if (C.running) return; S.sessions[S.cur] = null; C.msgs = []; C.title = ''; renderClaude(); }), ib('x', 'Close (Esc)', toggleClaude)),
    C.title && S.sessions[S.cur] ? h('div', { class: 'cl-title', title: C.title }, icon('history'), h('span', {}, C.title)) : null,
    h('div', { class: 'cl-presets' }, (S.cfg.presets || []).map(p => h('button', { class: 'chip-btn', disabled: !S.cur || C.running, onclick: preset(p), title: p.prompt }, icon('spark'), p.name))),
    h('div', { class: 'cl-out', id: 'clout', 'aria-live': 'polite' }, C.msgs.length ? C.msgs.map((m, i) => h('div', { class: 'msg ' + m.role + (m.err ? ' err' : '') },
      m.role === 'user' ? clip(m.text) : h('div', { class: 'mtx md' }, md(m.text)), m.err ? h('span', { class: 'e' }, m.err) : null, C.running && i === last ? typing() : null))
      : empty('spark', 'Ask anything about this repo', 'Use a preset or add context below. Claude is read-only unless you raise its access below.')),
    h('div', { class: 'cl-input' },
      h('div', { class: 'cl-ctx' }, h('span', { class: 'hint' }, 'Add context:'),
        h('button', { class: 'chip-btn', onclick: add(commitText) }, icon('plus'), 'Commit'), h('button', { class: 'chip-btn', onclick: add(async () => S.diff || '(no diff selected)') }, icon('plus'), 'Diff'),
        h('button', { class: 'chip-btn', onclick: add(stagedDiff) }, icon('plus'), 'Staged diff')),
      ta,
      h('div', { class: 'cl-actions' },
        h('select', { class: 'perm', 'aria-label': 'What Claude may do', title: 'What Claude may do in this repository', onchange: e => { C.perm = e.target.value; renderClaude(); } },
          [['read', 'Read-only'], ['edit', 'Edit files'], ['git', 'Edit files + git commands'], ['full', 'Full access (any command)']].map(([v, t]) => h('option', { value: v, selected: C.perm === v }, t))),
        C.perm === 'read' ? h('span', { class: 'mode' }, icon('lock'), 'Read-only')
          : h('span', { class: 'mode w' + (C.perm === 'full' ? ' danger' : '') }, icon('alert'), { edit: 'Can modify files', git: 'Can modify files and run git (fetch, merge, push…)', full: 'Runs any command without asking' }[C.perm]), h('span', { class: 'sp' }),
        C.running ? btn('Stop', guard(() => api('POST', '/api/claude/stop', { path: S.cur })), { icon: 'stop' })
          : btn('Send', guard(() => runClaude(false)), { cls: 'pri', icon: 'send', disabled: !S.cur }))));
  const o = $('#clout'); o.scrollTop = o.scrollHeight;
}
// Saved chats of the open repo (the server records every turn); picking one shows it and the next prompt resumes that session.
async function chatsPop(anchor) {
  if (!S.cur) return toast('Open a repository first', 'info');
  const C = S.claude, list = h('div', { class: 'chats' }, loading('Loading chats…'));
  openPop(anchor, h('div', { class: 'pop-t' }, 'Chats in ' + base(S.cur)), list);
  const fill = async () => {
    const chats = await api('GET', '/api/claude/chats?' + q({ path: S.cur }));
    put(list, chats.length ? chats.map(c => h('div', { class: 'chat-row' + (c.id === S.sessions[S.cur] ? ' sel' : ''), title: c.title + '\n' + fullDate(c.updated), ...press(guard(async () => {
      if (C.running) throw new Error('Claude is still running');
      const full = await api('GET', '/api/claude/chat?' + q({ id: c.id }));
      S.sessions[S.cur] = full.id; C.msgs = full.msgs; C.title = full.title; if (full.perm) C.perm = full.perm;
      closePop(); renderClaude(); $('#cprompt')?.focus();
    })) },
      h('div', { class: 'ct' }, h('span', { class: 'nm' }, c.title), h('span', { class: 'dim' }, rel(c.updated) + ' · ' + c.turns + (c.turns === 1 ? ' message' : ' messages'))),
      ib('trash', 'Delete this chat', guard(async () => {
        await api('POST', '/api/claude/chat/delete', { id: c.id });
        if (S.sessions[S.cur] === c.id) { S.sessions[S.cur] = null; C.msgs = []; C.title = ''; renderClaude(); }
        await fill();
      }), 'act'))) : h('div', { class: 'dim' }, 'No saved chats for this repository yet.'));
  };
  await guard(fill)();
}
async function runClaude(fill) {
  const C = S.claude, path = S.cur; if (!C.prompt.trim() || C.running) return;
  const a = { role: 'assistant', text: '' }; let text = '';
  C.msgs.push({ role: 'user', text: C.prompt }, a); C.prompt = ''; C.running = true; renderClaude();
  let raf = 0; // re-render markdown at most once per frame while streaming
  const upd = () => raf ||= requestAnimationFrame(() => { raf = 0; const els = document.querySelectorAll('#clout .mtx'), o = $('#clout'); if (els.length) { put(els[els.length - 1], md(a.text)); o.scrollTop = o.scrollHeight; } });
  if (!S.sessions[path]) C.title = C.msgs.at(-2).text.trim().split('\n')[0].slice(0, 80);
  try {
    await stream('/api/claude', { path, prompt: C.msgs.at(-2).text, sessionId: S.sessions[path] || undefined, perm: C.perm }, ev => {
      // each assistant message is its own block: keep them apart instead of gluing sentences together
      if (ev.type === 'text') { text += ev.text; a.text += (a.text && !a.text.endsWith('\n') ? '\n\n' : '') + ev.text; upd(); }
      else if (ev.type === 'session') S.sessions[path] = ev.id;
      else if (ev.type === 'error') { a.err = ev.message; renderClaude(); }
      else if (ev.type === 'err') logLine(ev.text, 'err');
    });
  } catch (e) { a.err = e.message; }
  finally { C.running = false; if (!a.text && !a.err) a.text = '(no output)'; if (S.claudeOpen) renderClaude(); }
  if (fill && text.trim()) { S.msg = text.trim().replace(/^```\w*\n?|\n?```$/g, '').trim(); S.sel = 'wc'; renderList(); renderDetail(); toast('Commit message filled from Claude'); }
}

// ---------- keyboard ----------
document.addEventListener('mousedown', e => { if (!e.target.closest('#pop')) closePop(); });
$('#cq').addEventListener('input', e => { S.cq = e.target.value; renderList(); });
$('#q').addEventListener('input', e => { S.filter = e.target.value; renderSide(); });
document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName), pop = $('#pop');
  if (!pop.hidden && pop.classList.contains('ctx') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault(); const it = [...pop.querySelectorAll('.mi:not(:disabled)')], i = it.indexOf(document.activeElement);
    it[(i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length]?.focus(); return;
  }
  if (!pop.hidden && e.key !== 'Escape') return;
  if (e.key === 'Escape') { if (!$('#pop').hidden) closePop(); else if (S.claudeOpen) toggleClaude(); if (typing) e.target.blur(); }
  else if (e.ctrlKey && e.key === 'k') { e.preventDefault(); $('#q').focus(); $('#q').select(); }
  else if (e.ctrlKey && e.key === 'f') { e.preventDefault(); $('#cq').focus(); $('#cq').select(); }
  else if (e.ctrlKey && e.key === 'Enter' && e.target.id === 'cprompt') { e.preventDefault(); guard(() => runClaude(false))(); }
  else if (e.ctrlKey && e.key === 'Enter' && e.target.closest?.('.commitbox') && S.sel === 'wc') { e.preventDefault(); doCommit(false); }
  else if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'j' || e.key === 'k') && S.cur) {
    const ids = ['wc', ...S.log.filter(matchC).map(c => c.hash)], i = ids.indexOf(S.sel), n = ids[Math.max(0, Math.min(ids.length - 1, i + (e.key === 'j' ? 1 : -1)))];
    if (n && n !== S.sel) { select(n); $('#list .row.sel')?.scrollIntoView({ block: 'nearest' }); }
  }
  else if (!typing && e.key === 'F5') { e.preventDefault(); refresh(); }
});

// ---------- data ----------
const timers = {};
const poll = (k, fn) => { clearTimeout(timers[k]); timers[k] = setTimeout(fn, 2000); };
const loadRepos = guard(async () => {
  const r = await api('GET', '/api/repos'), was = S.scanning;
  S.repos = r.repos; S.scanning = r.scanning; renderSide();
  if (r.scanning) poll('repos', loadRepos); else if (was) loadRemote(); // cloned flags depend on the scan
});
const loadRemote = guard(async () => {
  const r = await api('GET', '/api/remote-repos');
  S.remote = r.repos; S.remoteRefreshing = r.refreshing; S.remoteErrors = r.errors || []; renderSide();
  if (r.refreshing) poll('remote', loadRemote);
});
const loadAuto = guard(async () => { S.auto = { ...S.auto, ...await api('GET', '/api/auto/status') }; renderSide(); });
async function openRepo(path) {
  Object.assign(S, { cur: path, sel: 'wc', file: null, diff: '', log: [], status: null, branches: null, view: null, detail: null, more: false, loading: true, msel: new Set(), anchor: null });
  renderSide(); renderToolbar(); renderList(); renderDetail(); if (S.claudeOpen) renderClaude();
  watchRepo(path);
  await refresh();
}
// Live updates: the server pushes 'change' when repo files change; refresh now, or on return if the window is hidden
let watchES = null, staleWhileHidden = false;
function watchRepo(path) {
  watchES?.close();
  watchES = new EventSource('/api/watch?' + q({ path, t: TOKEN }));
  watchES.onmessage = () => { if (document.hidden) staleWhileHidden = true; else liveRefresh(); };
}
const liveRefresh = async () => {
  await refresh();
  const f = S.file; if (S.sel !== 'wc' || !f || S.view) return; // re-read the open working-copy diff in place (no blank flash)
  const t = await api('GET', '/api/git/diff?' + q({ path: S.cur, file: f.replace(/#s$/, ''), staged: f.endsWith('#s') ? 1 : 0 })).then(r => r.text, () => null);
  if (t != null && S.file === f && !S.view && t !== S.diff) { S.diff = t; renderDetail(); }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && staleWhileHidden) { staleWhileHidden = false; liveRefresh(); } });
const refresh = guard(async () => {
  if (!S.cur) return; const p = S.cur, qs = q({ path: p });
  try {
    const [st, br, lg] = await Promise.all([api('GET', '/api/git/status?' + qs), api('GET', '/api/git/branches?' + qs), api('GET', '/api/git/log?' + qs + '&limit=200&all=1')]);
    if (p !== S.cur) return;
    S.status = st; S.branches = br; S.log = lg; S.more = lg.length >= 200;
    S.auto[p] = { ...S.auto[p], ahead: st.ahead, behind: st.behind, dirty: st.files.length > 0, branch: st.branch };
  } finally { if (p === S.cur) { S.loading = false; renderSide(); renderToolbar(); renderList(); renderDetail(); } }
});
renderSide(); renderToolbar(); renderList(); renderDetail(); renderLogHead();
guard(async () => { S.cfg = await api('GET', '/api/config'); })().then(() => Promise.all([loadRepos(), loadRemote(), loadAuto()]));
setInterval(loadAuto, 30000);
