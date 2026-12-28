import { t, getLang } from './i18n.js';

const group = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
export const num = (n) => group.format(Math.round(n));
export const inr = (n) => (n < 0 ? '−₹' : '₹') + num(Math.abs(n));
export const pct = (n, d = 2) => String(Number(n.toFixed(d)));
const trim = (n) => pct(n, n >= 100 ? 0 : n >= 10 ? 1 : 2);

/** 1250000 -> "12.5 lakh" */
export function words(n) {
  if (n >= 9.995e6) return t('words_c', { n: trim(n / 1e7) });
  if (n >= 99950) return t('words_l', { n: trim(n / 1e5) });
  if (n >= 1000) return t('words_k', { n: trim(n / 1e3) });
  return '';
}
/** Compact axis label: ₹2.5L */
export function short(n) {
  if (n >= 1e7) return `₹${trim(n / 1e7)}Cr`;
  if (n >= 1e5) return `₹${trim(n / 1e5)}L`;
  if (n >= 1e3) return `₹${trim(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
}
/** Accepts 5,00,000 · 5L · 1.2 cr · 50k. NaN when there is no number. */
export function parse(text) {
  const m = String(text).toLowerCase().replace(/[₹,\s]/g, '').match(/^(\d*\.?\d+|\d+\.)(k|l|lakhs?|lacs?|cr|crores?)?\.?$/);
  if (!m) return NaN;
  const mult = !m[2] ? 1 : m[2][0] === 'k' ? 1e3 : m[2][0] === 'l' ? 1e5 : 1e7;
  return parseFloat(m[1]) * mult;
}
export function span(months) {
  if (!Number.isFinite(months)) return t('never');
  const y = Math.floor(months / 12), m = months % 12, out = [];
  if (y) out.push(y === 1 ? t('y1') : t('y', { n: y }));
  if (m || !y) out.push(m === 1 ? t('m1') : t('m', { n: m }));
  return out.join(' ');
}
/** Month index (year*12 + month) -> "Jan 2031" */
export function when(index) {
  return new Date(Math.floor(index / 12), index % 12, 1).toLocaleDateString(getLang() === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', { month: 'short', year: 'numeric' });
}
export const monthName = (m) => new Date(2026, m, 1).toLocaleDateString(getLang() === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short' });
export const thisMonth = () => { const d = new Date(); return d.getFullYear() * 12 + d.getMonth(); };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
