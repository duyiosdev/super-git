// Lane layout + per-row SVG. Row height RH, lane width LW.
export const RH = 28, LW = 14;
const COLORS = ['#4d8cf5', '#e5534b', '#57ab5a', '#c69026', '#b083f0', '#39c5cf', '#e275ad', '#f0883e'];
export function layout(commits) {
  let lanes = [], max = 1;
  const rows = commits.map(c => {
    let col = lanes.indexOf(c.hash);
    const had = col >= 0;
    if (!had) { col = lanes.indexOf(null); if (col < 0) col = lanes.length; lanes[col] = c.hash; }
    const top = lanes.slice(), next = lanes.slice(), merges = [];
    next[col] = c.parents[0] || null;
    lanes.forEach((x, j) => { if (j !== col && x === c.hash) { next[j] = null; merges.push(j); } });
    const forks = [];
    c.parents.slice(1).forEach(p => {
      let i = next.indexOf(p);
      if (i < 0) { i = next.indexOf(null); if (i < 0) i = next.length; next[i] = p; }
      forks.push(i);
    });
    while (next.length && next[next.length - 1] === null) next.pop();
    max = Math.max(max, top.length, next.length, col + 1);
    lanes = next;
    return { col, had, top, next, merges, forks, c };
  });
  return { rows, width: max * LW + 8 };
}
const NS = 'http://www.w3.org/2000/svg';
const el = (t, a) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
export function rowSvg(r, width, head) {
  const svg = el('svg', { width, height: RH });
  const x = j => j * LW + LW / 2 + 2, my = RH / 2, col = x => COLORS[x % COLORS.length];
  const line = (x1, y1, x2, y2, j) => svg.append(el('line', { x1, y1, x2, y2, stroke: col(j), 'stroke-width': 2 }));
  r.top.forEach((h, j) => {
    if (!h || j === r.col) return;
    if (h === r.c.hash) line(x(j), 0, x(r.col), my, j);       // lane merging into this commit
    else line(x(j), 0, x(j), RH, j);                            // pass-through
  });
  if (r.had) line(x(r.col), 0, x(r.col), my, r.col);
  if (r.next[r.col]) line(x(r.col), my, x(r.col), RH, r.col);
  r.forks.forEach(i => line(x(r.col), my, x(i), RH, i));
  svg.append(el('circle', { cx: x(r.col), cy: my, r: 4, fill: col(r.col), stroke: "var(--bg)", "stroke-width": 2 }));
  return svg;
}
