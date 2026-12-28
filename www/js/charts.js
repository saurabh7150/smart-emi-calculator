/** Small SVG charts with a shared tooltip. All text in SVG goes through esc(). */
import { esc, short } from './format.js';

const tip = () => document.getElementById('tip');
const css = (n) => `var(--${n})`;

function ticks(max) {
  const raw = max / 3, mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) || mag;
  const out = [];
  for (let v = 0; v <= max + step * 0.999 && out.length < 6; v += step) out.push(v);
  return out;
}
function showTip(x, y, title, rows) {
  const el = tip();
  el.innerHTML = `<b>${esc(title)}</b>` + rows.map((r) => `<div><i style="background:${r.color}"></i><span>${esc(r.name)}</span><strong>${esc(r.value)}</strong></div>`).join('');
  el.hidden = false;
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
  el.style.top = (y - h - 14 < 70 ? y + 18 : y - h - 14) + 'px';
}
export const hideTip = () => { tip().hidden = true; };

const frame = (w, h, L, B, ys, y) => ys.map((v) => `<line x1="${L}" x2="${w}" y1="${y(v)}" y2="${y(v)}" stroke="${css('line')}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${esc(short(v))}</text>`).join('');

/** Stacked columns. data: [{label, title, parts:[n, n]}], series: [{name,color}] */
export function columns(host, data, series, fmt) {
  const w = host.clientWidth, h = host.clientHeight;
  if (!w || !data.length) return;
  const L = 58, B = 26, T = 8;
  const ys = ticks(Math.max(...data.map((d) => d.parts.reduce((a, b) => a + b, 0))));
  const y = (v) => T + (h - B - T) * (1 - v / ys.at(-1));
  const band = (w - L) / data.length, bw = Math.min(24, band * 0.66);
  const every = Math.ceil(30 / band);
  host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="group">${frame(w, h, L, B, ys, y)}` + data.map((d, i) => {
    const cx = L + band * (i + 0.5), x = cx - bw / 2;
    let base = 0;
    const bars = d.parts.map((v, k) => {
      const y1 = y(base), y0 = y((base += v)), top = k === d.parts.length - 1;
      const hgt = Math.max(0, y1 - y0 - (k ? 2 : 0)), r = top ? Math.min(4, hgt, bw / 2) : 0;
      return `<path fill="${series[k].color}" d="M${x} ${y0 + hgt}V${y0 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0 + hgt}z"/>`;
    }).join('');
    return `<g tabindex="0" role="img" data-i="${i}" aria-label="${esc(d.title + ': ' + d.parts.map((v, k) => series[k].name + ' ' + fmt(v)).join(', '))}"><rect class="hit" x="${cx - band / 2}" y="0" width="${band}" height="${h - B}"/>${bars}${i % every === 0 ? `<text x="${cx}" y="${h - 6}" text-anchor="middle">${esc(d.label)}</text>` : ''}</g>`;
  }).join('') + '</svg>';
  const show = (e) => {
    const g = e.target.closest('g[data-i]');
    if (!g) return hideTip();
    const d = data[g.dataset.i], b = g.getBoundingClientRect();
    showTip(b.left + b.width / 2, b.top + 40, d.title, d.parts.map((v, k) => ({ name: series[k].name, color: series[k].color, value: fmt(v) })));
  };
  const svg = host.firstChild;
  svg.onpointermove = svg.onpointerdown = show;
  svg.addEventListener('focusin', show);
  svg.addEventListener('focusout', hideTip);
  svg.onpointerleave = hideTip;
}

/** Lines sharing one x axis in months. series: [{name,color,points:[n...]}], points[0] = today. */
export function lines(host, series, { fmt, xLabel, tipTitle }) {
  const w = host.clientWidth, h = host.clientHeight;
  if (!w) return;
  const L = 58, B = 26, T = 8, R = 8;
  const n = Math.max(...series.map((s) => s.points.length)) - 1;
  const ys = ticks(Math.max(...series.flatMap((s) => s.points)));
  const x = (i) => L + ((w - L - R) * i) / n, y = (v) => T + (h - B - T) * (1 - v / ys.at(-1));
  const marks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(n * f)).filter((v, i, a) => a.indexOf(v) === i && (w > 420 || i % 2 === 0));
  host.innerHTML = `<svg viewBox="0 0 ${w} ${h}" tabindex="0" role="img" aria-label="${esc(series.map((s) => s.name).join(', '))}">${frame(w, h, L, B, ys, y)}`
    + marks.map((m) => `<text x="${x(m)}" y="${h - 6}" text-anchor="${m === 0 ? 'start' : m === n ? 'end' : 'middle'}">${esc(xLabel(m))}</text>`).join('')
    + series.map((s) => `<path d="M${s.points.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${x(s.points.length - 1)}" cy="${y(s.points.at(-1))}" r="5" fill="${s.color}" stroke="${css('bg')}" stroke-width="2"/>`).join('')
    + `<line class="cross" y1="${T}" y2="${h - B}" stroke="${css('edge')}" visibility="hidden"/><rect class="hit" x="${L}" y="0" width="${w - L}" height="${h - B}" style="fill:transparent"/></svg>`;
  const svg = host.firstChild, cross = svg.querySelector('.cross');
  let at = 0;
  const show = (i) => {
    at = Math.max(0, Math.min(n, i));
    cross.setAttribute('x1', x(at)); cross.setAttribute('x2', x(at)); cross.setAttribute('visibility', 'visible');
    const b = svg.getBoundingClientRect();
    showTip(b.left + x(at), b.top + 50, tipTitle(at), series.map((s) => ({ name: s.name, color: s.color, value: fmt(s.points[at] ?? 0) })));
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); hideTip(); };
  svg.onpointermove = svg.onpointerdown = (e) => show(Math.round(((e.clientX - svg.getBoundingClientRect().left - L) / (w - L - R)) * n));
  svg.onpointerleave = svg.onblur = hide;
  svg.onfocus = () => svg.matches(':focus-visible') && show(at);
  svg.onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) { e.preventDefault(); show(at + d * Math.max(1, Math.round(n / 24))); }
  };
}
