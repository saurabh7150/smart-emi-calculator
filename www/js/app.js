import * as L from './engine.js';
import { WHATSAPP, WHATSAPP_IN_APP, GST_ON_FEE, TYPES } from './config.js';
import { t, setLang, getLang } from './i18n.js';
import { num, inr, pct, words, parse, span, when, monthName, thisMonth, esc } from './format.js';
import { columns, lines, hideTip } from './charts.js';

const $ = (id) => document.getElementById(id);
// Printing is not available inside a frame or the Android/iOS shell.
const native = !!window.Capacitor?.isNativePlatform?.();
const framed = window.self !== window.top || native;
const KEY = 'bf-smart-emi-v1';
const TOOLS = { emi: 'emi', compare: 'compare', close: 'close-early', combine: 'combine', safe: 'safe-emi' };
const ICONS = {
  emi: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  compare: '<path d="M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/>',
  close: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  combine: '<path d="M4 5c5 0 5 7 10 7h6M4 12h10M4 19c5 0 5-7 10-7M17 9l3 3-3 3"/>',
  safe: '<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z"/><path d="M8.500 12l2.500 2.500 4.500-5"/>',
};

/* ---------- state ---------- */
const clone = (o) => JSON.parse(JSON.stringify(o));
function defaults() {
  const c = TYPES.car;
  return {
    emi: { type: 'car', find: 'emi', kind: 'reducing', amount: c.amount, rate: c.rate, months: c.months, payment: 12000, fee: c.fee, other: 0, start: thisMonth() + 1, rise: 1 },
    compare: { amount: 500000, offers: [
      { name: '', kind: 'flat', value: 9.5, months: 60, fee: 1, other: 0 },
      { name: '', kind: 'reducing', value: 15.5, months: 60, fee: 2, other: 0 },
      { name: '', kind: 'emi', value: 12400, months: 60, fee: 1.5, other: 5000 }] },
    close: { amount: 2500000, rate: 8.5, months: 180, extra: 3000, step: 5, lump: 0, lumpAt: 12, fee: 0 },
    combine: { loans: [
      { name: '', ex: 'ex_car', balance: 300000, emi: 11000, months: 33 },
      { name: '', ex: 'ex_card', balance: 80000, emi: 8000, months: 12 },
      { name: '', ex: 'ex_personal', balance: 150000, emi: 8200, months: 24 }],
      cash: 100000, rate: 15.5, months: 48, closePct: 3, fee: 2, sideRate: 18, car: 0 },
    safe: { income: 80000, emis: 8000, expenses: 35000, rate: 14, months: 60 },
  };
}
let S = { lang: 'en', tool: 'emi', unit: 'y', sched: 'year', open: {}, touched: {}, saved: [], ...defaults() };

function valid(d) {
  return d && TYPES[d.emi?.type] && Array.isArray(d.compare?.offers) && Array.isArray(d.combine?.loans) && d.close && d.safe && Array.isArray(d.saved);
}
function load(data) {
  if (valid(data)) S = { ...S, ...clone(data) };
  setLang(S.lang);
}
let saveTimer;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: keep working */ } }, 200);
}
const get = (path) => path.split('.').reduce((o, k) => o[k], S);
function set(path, v) {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((o, k) => o[k], S)[last] = v;
  S.touched[S.tool] = true;
}

/* ---------- inputs ---------- */
const F = {}; // field settings by path, rebuilt with each form
const LIMIT = { money: 1e9, rate: 60, months: 600, pct: 30 };

function show(path) {
  const { type } = F[path], v = get(path);
  if (type === 'text') return v;
  if (!v && !F[path].zero) return '';
  if (type === 'money') return num(v);
  if (type === 'months' && F[path].unit === 'y') return pct(v / 12, 2);
  return pct(v, 3);
}
function read(path, text) {
  const f = F[path];
  if (f.type === 'text') return text.slice(0, 40);
  let v = parse(text);
  if (!Number.isFinite(v)) return 0;
  if (f.type === 'months') v = Math.round(f.unit === 'y' ? v * 12 : v);
  return Math.min(v, f.limit ?? LIMIT[f.type]);
}
const toSlider = (f, v) => (f.type === 'money' ? (1000 * Math.log(Math.max(v, f.min) / f.min)) / Math.log(f.max / f.min) : v);
function fromSlider(f, pos) {
  if (f.type !== 'money') return +pos;
  if (+pos >= 1000) return f.max;
  const v = f.min * (f.max / f.min) ** (pos / 1000), step = 10 ** Math.floor(Math.log10(v)) / 20;
  return Math.round(Math.round(v / step) * step);
}
function field(path, label, type, o = {}) {
  const f = (F[path] = { type, unit: type === 'months' && !o.fixed ? S.unit : 'm', ...o });
  const id = 'i-' + path.replace(/\./g, '-');
  const before = type === 'money' ? '<span aria-hidden="true">₹</span>' : '';
  let after = o.suffix ? `<span>${esc(o.suffix)}</span>` : type === 'rate' ? `<span>${esc(t('per_year'))}</span>` : '';
  if (type === 'months' && !o.fixed) after = seg('unit', [['y', t('yrs')], ['m', t('mos')]], id);
  if (o.kind) after = seg(o.kind, [['reducing', t('reducing')], ['flat', t('flat')]], id);
  let slider = '';
  if (o.max) {
    const step = type === 'money' ? 1 : type === 'rate' ? 0.05 : f.unit === 'y' ? 12 : 1;
    const [min, max] = type === 'money' ? [0, 1000] : [type === 'months' && f.unit === 'y' ? 12 : o.min, o.max];
    slider = `<input type="range" id="${id}-s" data-slide="${path}" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}">`;
  }
  return `<div class="f"><label for="${id}">${esc(label)}</label><div class="box${type === 'text' ? ' txt' : ''}">${before}<input id="${id}" data-k="${path}" ${type === 'text' ? 'maxlength="40"' : 'inputmode="decimal"'} placeholder="${esc(o.placeholder ?? '')}" ${o.max || o.hint !== undefined || type === 'money' ? `aria-describedby="${id}-h"` : ''}>${after}</div>${slider}${type === 'money' || o.hint !== undefined ? `<div class="hint" id="${id}-h"></div>` : ''}</div>`;
}
function seg(path, opts, scope = '', full) {
  const v = path === 'unit' ? S.unit : get(path);
  return `<div class="seg${full ? ' full' : ''}" role="group">${opts.map(([k, l]) => `<button type="button" id="g-${path.replace(/\./g, '-')}-${k}${scope && '-' + scope}" data-set="${path}" data-val="${k}" aria-pressed="${v === k}">${esc(l)}</button>`).join('')}</div>`;
}
const group = (title, html) => `<fieldset class="group">${title ? `<legend>${esc(title)}</legend>` : ''}${html}</fieldset>`;
const two = (a, b) => `<div class="two wide">${a}${b}</div>`;

function sync(path, keepText) {
  const f = F[path], id = 'i-' + path.replace(/\./g, '-'), v = get(path);
  if (!keepText) $(id).value = show(path);
  const s = $(id + '-s');
  if (s) {
    s.value = toSlider(f, v || 0);
    s.style.setProperty('--p', `${(100 * (s.value - s.min)) / (s.max - s.min)}%`);
    s.setAttribute('aria-valuetext', f.type === 'money' ? inr(v) : f.type === 'months' ? span(v) : `${pct(v)}%`);
  }
  const h = $(id + '-h');
  if (h) {
    const r = f.hint?.() ?? '';
    const w = f.type === 'money' && v ? words(v) : '';
    h.textContent = [w, typeof r === 'string' ? r : r.text].filter(Boolean).join(' · ');
    h.classList.toggle('bad', !!r.bad);
  }
}
const syncAll = (except) => Object.keys(F).forEach((p) => sync(p, p === except));

const FORMS = {
  emi() {
    const s = S.emi, type = TYPES[s.type], out = [];
    const amount = field('emi.amount', t('amount'), 'money', { min: 50000, max: 5e7 });
    const months = field('emi.months', t('months'), 'months', { min: 3, max: Math.max(type.maxMonths, 12) });
    const rate = field('emi.rate', t('rate'), 'rate', { min: 5, max: 36, kind: 'emi.kind' });
    const pay = field('emi.payment', t('payment'), 'money', { min: 1000, max: 1e6 });
    if (s.find !== 'amount') out.push(amount); else delete F['emi.amount'];
    if (s.find !== 'emi') out.push(pay); else delete F['emi.payment'];
    if (s.find !== 'rate') out.push(rate); else delete F['emi.rate'];
    if (s.find !== 'months') out.push(months); else delete F['emi.months'];
    const y0 = Math.floor(thisMonth() / 12);
    const sel = (part, list, now) => `<select id="start-${part}" data-start="${part}" aria-label="${esc(t('first_emi') + ' ' + t(part === 'm' ? 'month' : 'year'))}">${list.map(([v, l]) => `<option value="${v}"${v === now ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const chips = `<div class="chips" role="group" aria-label="${esc(t('loan_type'))}">${Object.keys(TYPES).map((k) => `<button type="button" id="type-${k}" data-type="${k}" aria-pressed="${s.type === k}">${esc(t(k))}</button>`).join('')}</div>`;
    return group('', `<div>${chips}</div><div><span class="lab">${esc(t('find'))}</span>${seg('emi.find', [['emi', t('f_emi')], ['amount', t('f_amount')], ['months', t('f_months')], ['rate', t('f_rate')]], '', true)}</div>${out.join('')}`)
      + group(t('fees'), two(field('emi.fee', t('fee'), 'pct', { suffix: '%', zero: 1, hint: () => t('fee_hint', { x: inr(emiResult().feeRs || 0), g: GST_ON_FEE }) }), field('emi.other', t('other'), 'money', { zero: 1, hint: () => (S.emi.other ? '' : t('other_hint')) })))
      + group(t('first_emi'), `<div class="two">${sel('m', Array.from({ length: 12 }, (_, i) => [i, monthName(i)]), s.start % 12)}${sel('y', Array.from({ length: 36 }, (_, i) => [y0 - 30 + i, String(y0 - 30 + i)]), Math.floor(s.start / 12))}</div>`);
  },
  compare() {
    const s = S.compare;
    return group('', field('compare.amount', t('amount'), 'money', { min: 50000, max: 5e7 }))
      + group('', s.offers.map((o, i) => {
        const p = `compare.offers.${i}.`;
        const kinds = ['reducing', 'flat', 'emi'].map((k) => [k, t('k_' + k)]);
        return `<div class="item"><div class="item-top"><div class="box txt"><input id="i-${p.replace(/\./g, '-')}name" data-k="${p}name" maxlength="40" aria-label="${esc(t('offer_name'))}" placeholder="${esc(t('offer', { n: i + 1 }))}"></div>${s.offers.length > 1 ? `<button type="button" class="link" id="rm-offer-${i}" data-rm="compare.offers.${i}" aria-label="${esc(t('remove') + ' ' + offerName(o, i))}">${esc(t('remove'))}</button>` : ''}</div>`
          + ((F[p + 'name'] = { type: 'text' }), `<div><span class="lab">${esc(t('quote'))}</span>${seg(p + 'kind', kinds, '', true)}</div>`)
          + two(o.kind === 'emi' ? field(p + 'value', t('payment'), 'money') : field(p + 'value', t('rate'), 'rate', { suffix: '%' }), field(p + 'months', t('months'), 'months', { fixed: 1, suffix: t('mos'), hint: () => span(get(p + 'months')) }))
          + two(field(p + 'fee', t('fee'), 'pct', { suffix: '%', zero: 1 }), field(p + 'other', t('other'), 'money', { zero: 1 })) + '</div>';
      }).join('') + (s.offers.length < 4 ? `<button type="button" class="btn" id="add-offer" data-add="offer">${esc(t('add_offer'))}</button>` : ''));
  },
  close() {
    const s = S.close;
    return group('', field('close.amount', t('bal_now'), 'money', { min: 50000, max: 5e7 }) + field('close.rate', t('rate'), 'rate', { min: 5, max: 36 })
      + field('close.months', t('left'), 'months', { min: 3, max: 360, hint: () => t('cur_emi', { x: inr(L.emi(s.amount, s.rate, s.months)) }) }))
      + group(t('ways'), field('close.extra', t('extra'), 'money', { zero: 1 }) + field('close.step', t('step'), 'pct', { suffix: t('step_u'), zero: 1 })
        + two(field('close.lump', t('lump'), 'money', { zero: 1 }), field('close.lumpAt', t('lump_at'), 'months', { fixed: 1, suffix: t('lump_u') }))
        + field('close.fee', t('pre_fee'), 'pct', { suffix: t('pre_fee_u'), zero: 1, hint: () => t('pre_hint') }));
  },
  combine() {
    const s = S.combine;
    return group(t('loans_now'), s.loans.map((l, i) => {
      const p = `combine.loans.${i}.`;
      F[p + 'name'] = { type: 'text' };
      const about = () => {
        const v = get(p.slice(0, -1)), r = L.rateFor(v.balance, v.emi, v.months);
        if (!v.balance || !v.emi || !v.months) return '';
        return r === null ? { text: t('about_bad'), bad: 1 } : t('about_rate', { r: pct(r, 1) });
      };
      return `<div class="item"><div class="item-top"><div class="box txt"><input id="i-${p.replace(/\./g, '-')}name" data-k="${p}name" maxlength="40" aria-label="${esc(t('loan_name'))}" placeholder="${esc(loanName(l, i))}"></div>${s.loans.length > 1 ? `<button type="button" class="link" id="rm-loan-${i}" data-rm="combine.loans.${i}" aria-label="${esc(t('remove') + ' ' + loanName(l, i))}">${esc(t('remove'))}</button>` : ''}</div>`
        + field(p + 'balance', t('bal'), 'money') + two(field(p + 'emi', t('emi_s'), 'money'), field(p + 'months', t('months_left'), 'months', { fixed: 1, hint: about })) + '</div>';
    }).join('') + (s.loans.length < 6 ? `<button type="button" class="btn" id="add-loan" data-add="loan">${esc(t('add_loan'))}</button>` : ''))
      + group(t('new_loan'), field('combine.cash', t('cash'), 'money', { zero: 1 }) + field('combine.rate', t('rate'), 'rate', { min: 5, max: 36 }) + field('combine.months', t('months'), 'months', { min: 6, max: 120 })
        + two(field('combine.fee', t('fee'), 'pct', { suffix: '%', zero: 1 }), field('combine.closePct', t('close_fee'), 'pct', { suffix: '%', zero: 1, hint: () => t('close_fee_u') }))
        + field('combine.car', t('car_value'), 'money', { hint: () => (s.car ? '' : t('car_hint')) }))
      + group(t('side'), field('combine.sideRate', t('side_rate'), 'rate', { hint: () => t('side_hint') }));
  },
  safe() {
    return group('', field('safe.income', t('income'), 'money', { min: 15000, max: 1e6, hint: () => t('income_hint') })
      + field('safe.emis', t('cur_emis'), 'money', { zero: 1 }) + field('safe.expenses', t('expenses'), 'money', { zero: 1, hint: () => t('exp_hint') }))
      + group(t('s_new'), field('safe.rate', t('rate'), 'rate', { min: 5, max: 36 }) + field('safe.months', t('months'), 'months', { min: 6, max: 360 }));
  },
};
const offerName = (o, i) => o.name || t('offer', { n: i + 1 });
const loanName = (l, i) => l.name || (l.ex ? t(l.ex) : t('loan_n', { n: i + 1 }));

/* ---------- results ---------- */
const stats = (list) => `<dl>${list.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const slab = (k, big, sub, list, mid) => `<div class="slab" id="slab"><div class="k">${esc(k)}</div><div class="big${mid ? ' mid' : ''}">${esc(big)}</div><div class="s">${esc(sub)}</div>${list ? stats(list) : ''}</div>`;
const note = (text, cls = '', extra = '') => `<div class="note ${cls}"><p>${esc(text)}</p>${extra}</div>`;
const problem = (key) => ({ html: slab(t('bad'), '—', t(key)), peek: [t('bad'), '—'] });
const btn = (act, label, cls = '') => `<button type="button" class="btn ${cls}" id="act-${act}" data-act="${act}">${esc(label)}</button>`;
const wa = (text) => native && !WHATSAPP_IN_APP ? '' : `<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent(t('wa_hi') + ' ' + text)}">${esc(t('wa'))}</a>`;
const legend = (list, line) => `<div class="key">${list.map((s) => `<span><i class="${line ? 'ln' : ''}" style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
const barRow = (name, value, parts, max) => `<div class="row"><div class="top"><span>${esc(name)}</span><b>${esc(value)}</b></div><div class="track">${parts.map((p) => `<i style="width:${Math.max(0, (100 * p.v) / max)}%;background:${p.c}"></i>`).join('')}</div></div>`;
const table = (heads, rows, cls = '') => `<div class="scroll ${cls}" tabindex="0"><table><thead><tr>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr class="${r.best ? 'best' : ''}">${r.cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const withGst = (amount, fee) => (amount * fee * (1 + GST_ON_FEE / 100)) / 100;

function emiResult() {
  const s = S.emi, flat = s.kind === 'flat' && s.find !== 'rate';
  let { amount: p, rate: q, months: n, payment: e } = s;
  if (s.find === 'emi') e = flat ? L.flatEmi(p, q, n) : L.emi(p, q, n);
  if (s.find === 'amount') p = flat ? (n > 0 ? (e * n) / (1 + (q * n) / 1200) : 0) : L.loanFor(e, q, n);
  if (s.find === 'months') {
    if (!p || !e) return { bad: 'bad_empty' };
    const room = e - (p * q) / 1200;
    n = flat ? (room > 0 ? Math.ceil(p / room - 1e-7) : Infinity) : L.monthsFor(p, q, e);
    if (n > L.MAX_MONTHS) return { bad: 'bad_emi' };
    if (flat) e = L.flatEmi(p, q, n);
  }
  if (!p || !n || !e) return { bad: 'bad_empty' };
  const r = flat || s.find === 'rate' ? L.rateFor(p, e, n) : q;
  if (r === null) return { bad: 'bad_rate' };
  const feeRs = withGst(p, s.fee), charges = feeRs + s.other;
  if (charges >= p) return { bad: 'bad_fees', feeRs };
  const plan = L.schedule({ principal: p, rate: r, payment: e });
  const apr = L.rateFor(p - charges, L.emi(p, r, n), n);
  return { p, n, e, r, q, flat, plan, feeRs, charges, apr, inHand: p - charges, paid: p + plan.interest };
}
function scheduleRows(plan, start) {
  if (S.sched === 'month') return plan.rows.map((r) => [when(start + r.month - 1), r.paid, r.principal, r.interest, r.balance]);
  return years(plan).map((y, i) => [t('year_n', { n: i + 1 }), y.paid, y.principal, y.interest, y.balance]);
}
function years(plan) {
  const out = [];
  for (const r of plan.rows) {
    const y = (out[Math.floor((r.month - 1) / 12)] ??= { paid: 0, principal: 0, interest: 0, balance: 0 });
    y.paid += r.paid + r.extra; y.principal += r.principal; y.interest += r.interest; y.balance = r.balance;
  }
  return out;
}

let draw = () => {};
let last = {};
const RESULTS = {
  emi() {
    const x = emiResult(), s = S.emi;
    last = x;
    if (x.bad) return problem(x.bad);
    const end = when(s.start + x.n - 1);
    const head = {
      emi: [t('r_emi'), inr(x.e), t('sub_emi', { t: span(x.n), d: end })],
      amount: [t('r_amount'), inr(x.p), t('sub_at', { e: inr(x.e), t: span(x.n) })],
      months: [t('r_months'), span(x.n), t('sub_emi', { t: span(x.n), d: end })],
      rate: [t('r_rate'), `${pct(x.r)}%`, t('sub_loan', { p: inr(x.p), t: span(x.n) })],
    }[s.find];
    const list = [[t('in_hand'), inr(x.inHand)], [t('total_int'), inr(x.plan.interest)], [t('total_fees'), inr(x.charges)], [t('total_paid'), inr(x.paid)], [t('apr'), `${pct(x.apr)}%`]];
    if (s.find !== 'emi' && s.find !== 'months') list.unshift([t('payment'), inr(x.e)]);
    const facts = [t('per100', { x: num((100 * x.paid) / x.inHand) })];
    const half = Math.floor(x.n / 2), owed = half ? x.plan.rows[half - 1].balance / x.p : 0;
    if (x.n >= 12 && owed > 0.51) facts.push(t('halfway', { d: when(s.start + half - 1), p: Math.round(owed * 100) }));
    facts.push(t('apr_note'));
    const series = [{ name: t('principal'), color: 'var(--c1)' }, { name: t('interest'), color: 'var(--c2)' }];
    draw = () => columns($('plot'), years(x.plan).map((y, i) => ({ label: String(i + 1), title: t('year_n', { n: i + 1 }), parts: [y.principal, y.interest] })), series, inr);
    let rise = '';
    if (TYPES[s.type].floating && !x.flat) {
      const c = L.rateChange(x.p, x.r, x.n, s.rise);
      const long = Number.isFinite(c.months);
      rise = `<div class="blk no-print"><h2>${esc(t('rise'))}</h2><div class="chips" role="group" aria-label="${esc(t('rise_by'))}">${[0.5, 1, 2].map((v) => `<button type="button" id="rise-${v * 10}" data-rise="${v}" aria-pressed="${s.rise === v}">+${v}%</button>`).join('')}</div>
        <dl class="list"><div><dt>${esc(t('rise_emi'))}</dt><dd>${esc(inr(c.emi))} (${esc(t('rise_more', { x: inr(c.emiChange) }))})</dd></div>${long ? `<div><dt>${esc(t('rise_or'))}</dt><dd>${esc(t('longer', { t: span(c.monthsChange) }))}</dd></div>` : ''}</dl>${long ? '' : note(t('rise_never'), 'warn')}</div>`;
    }
    const cells = S.open.sched ? scheduleRows(x.plan, s.start).map((r) => ({ cells: [r[0], ...r.slice(1).map(num)] })) : [];
    return {
      peek: [head[0], head[1]],
      html: slab(...head, list) + (x.flat ? note(t('flat_truth', { f: pct(x.q), r: pct(x.r, 1) }), 'warn') : '')
        + `<div class="acts">${btn('save', t('save'), 'main')}${btn('plan', t('plan_close'))}${wa(t('wa_emi', { type: t(s.type), p: inr(x.p), r: pct(x.r), t: span(x.n), e: inr(x.e) }))}</div>`
        + `<div class="note">${facts.map((f) => `<p>${esc(f)}</p>`).join('')}</div>`
        + `<div class="blk"><h2>${esc(t('ch_year'))}</h2>${legend(series)}<div class="plot" id="plot"></div></div>${rise}`
        + `<details id="sched"${S.open.sched ? ' open' : ''}><summary>${esc(t('schedule'))}</summary><div class="in"><div class="acts">${seg('sched', [['year', t('by_year')], ['month', t('by_month')]])}${btn('copy', t('copy'))}${framed ? '' : btn('print', t('print'))}</div>${table([t('c_when'), t('c_paid'), t('c_prin'), t('c_int'), t('c_bal')], cells, 'tall')}</div></details>`,
    };
  },
  compare() {
    const s = S.compare;
    if (!s.amount) return problem('bad_empty');
    const all = s.offers.map((o, i) => {
      if (!o.value || !o.months) return null;
      const charges = withGst(s.amount, o.fee) + o.other;
      if (charges >= s.amount) return null;
      const r = L.offer({ principal: s.amount, months: o.months, kind: o.kind, value: o.value, charges });
      return r.apr === null || r.rate === null ? null : { ...r, i, o, name: offerName(o, i) };
    }).filter(Boolean).sort((a, b) => a.apr - b.apr);
    if (!all.length) return problem(s.offers.some((o) => o.value && o.months) ? 'bad_rate' : 'bad_empty');
    const best = all[0], worst = all.reduce((a, b) => (b.cost > a.cost ? b : a));
    const sameT = all.every((o) => o.o.months === best.o.months), gap = worst.cost - best.cost, r = pct(best.apr);
    const sub = all.length === 1 ? t('cmp_one', { r }) : sameT && gap < 1 ? t('cmp_same') : sameT ? t('cmp_sub', { r, x: inr(gap), o: worst.name }) : t('cmp_sub_t', { r, n: all.length });
    const traps = [];
    const min = (list, f) => list.reduce((a, b) => (f(b) < f(a) - 0.005 ? b : a), list[0]);
    const lowQuote = min(all.filter((o) => o.o.kind !== 'emi'), (o) => o.o.value), lowEmi = min(all, (o) => o.emi), lowCost = min(all, (o) => o.cost);
    if (lowQuote && lowQuote !== best) traps.push(t('trap_quote', { o: lowQuote.name, r: pct(lowQuote.apr, 1) }));
    if (lowEmi !== best) traps.push(t('trap_emi', { o: lowEmi.name }));
    if (lowCost !== best && !sameT) traps.push(t('trap_total', { o: lowCost.name, b: best.name }));
    draw = () => {};
    return {
      peek: [t('cheapest'), best.name],
      html: slab(t('cheapest'), best.name, sub, [[t('payment'), inr(best.emi)], [t('in_hand'), inr(best.inHand)], [t('c_cost'), inr(best.cost)]])
        + (traps.length ? `<div class="note warn">${traps.map((x) => `<p>${esc(x)}</p>`).join('')}</div>` : '')
        + (all.length < s.offers.length ? note(t('bad_rate'), 'warn') : '')
        + `<div class="blk"><h2>${esc(t('ch_cost'))}</h2>${legend([{ name: t('interest'), color: 'var(--c1)' }, { name: t('total_fees'), color: 'var(--c2)' }])}<div class="rows">${all.map((o) => barRow(o.name, inr(o.cost), [{ v: o.interest, c: 'var(--c1)' }, { v: o.charges, c: 'var(--c2)' }], worst.cost || 1)).join('')}</div></div>`
        + `<div class="blk"><h2>${esc(t('rank'))}</h2>${table([t('c_offer'), t('c_emi'), t('c_apr'), t('c_hand'), t('c_cost')], all.map((o) => ({ best: o === best, cells: [o.name, inr(o.emi), `${pct(o.apr, 1)}%`, inr(o.inHand), inr(o.cost)] })))}<p class="sub">${esc(t('apr_note'))}</p></div>`
        + `<div class="acts">${wa(t('wa_cmp', { p: inr(s.amount), t: span(best.o.months), r }))}</div>`,
    };
  },
  close() {
    const s = S.close;
    if (!s.amount || !s.months) return problem('bad_empty');
    const payment = L.emi(s.amount, s.rate, s.months), base = { principal: s.amount, rate: s.rate, payment, feePct: s.fee };
    const now = L.schedule(base), sim = (x) => {
      const p = L.schedule({ ...base, ...x });
      return { ...p, saved: now.interest - p.interest, net: now.interest - p.interest - p.fees, sooner: now.months - p.months, put: p.rows.reduce((a, r) => a + r.extra + Math.max(0, r.paid - payment), 0) };
    };
    const plan = sim({ extra: s.extra, stepUp: s.step, lumps: s.lump ? [{ month: s.lumpAt || 1, amount: s.lump }] : [] });
    const start = thisMonth() + 1, active = plan.saved > 0.5;
    const nice = (v) => { const m = 10 ** Math.floor(Math.log10(v)) / 2; return Math.max(m, Math.round(v / m) * m); };
    const ex = nice(payment * 0.1), lu = nice(s.amount * 0.05);
    const ideas = [['extra', ex, t('idea_extra', { x: inr(ex) }), { extra: ex }], ['step', 5, t('idea_step'), { stepUp: 5 }], ['lump', lu, t('idea_lump', { x: inr(lu) }), { lumps: [{ month: 12, amount: lu }] }]]
      .map(([k, v, text, x]) => ({ k, v, text, r: sim(x) })).filter((i) => i.r.saved > 0 && !(s[i.k] === i.v));
    const series = [{ name: t('plan_now'), color: 'var(--c2)', points: [s.amount, ...now.rows.map((r) => r.balance)] }];
    if (active) series.push({ name: t('plan_new'), color: 'var(--c1)', points: [s.amount, ...plan.rows.map((r) => r.balance)] });
    draw = () => lines($('plot'), series, { fmt: inr, xLabel: (m) => when(start + m - 1), tipTitle: (m) => when(start + m - 1) });
    const list = [[t('save_int'), inr(plan.saved)]];
    if (plan.fees > 0.5) list.push([t('save_fee'), inr(plan.fees)], [t('save_net'), inr(plan.net)]);
    if (plan.put > 0.5) list.push([t('extra_paid'), inr(plan.put)]);
    list.push([t('payment'), inr(payment)]);
    return {
      peek: active ? [t('r_close'), span(plan.sooner)] : [t('payment'), inr(payment)],
      html: (active ? slab(t('r_close'), span(plan.sooner), t('close_sub', { a: span(plan.months), b: span(now.months) }), list) : slab(t('q_close'), t('close_none'), t('close_none_sub', { d: when(start + now.months - 1), i: inr(now.interest) }), null, true))
        + (active && plan.net <= 0 ? note(t('close_loss'), 'warn') : active && plan.put > 0.5 && !s.step ? note(t('per1000', { x: num((1000 * plan.saved) / plan.put) }), 'good') : '')
        + `<div class="blk"><h2>${esc(t('ch_bal'))}</h2>${legend(series, true)}<div class="plot" id="plot"></div></div>`
        + (ideas.length ? `<div class="blk"><h2>${esc(t('ideas'))}</h2>${ideas.map((i) => `<div class="idea"><div>${esc(i.text)}<small>${esc(t('idea_gain', { x: inr(i.r.net), t: span(i.r.sooner) }))}</small></div><button type="button" class="btn" id="idea-${i.k}" data-idea="${i.k}" data-v="${i.v}" aria-label="${esc(t('use') + ': ' + i.text)}">${esc(t('use'))}</button></div>`).join('')}</div>` : '')
        + `<div class="acts">${wa(t('wa_close', { p: inr(s.amount), r: pct(s.rate), t: span(s.months) }))}</div>`,
    };
  },
  combine() {
    const s = S.combine, loans = s.loans.filter((l) => l.balance && l.emi && l.months);
    if (!loans.length || !s.months) return problem('bad_empty');
    const old = loans.reduce((a, l) => a + l.balance, 0), f = Math.min(0.9, withGst(1, s.fee));
    const need = old * (1 + s.closePct / 100) + s.cash, charges = need / (1 - f) - need;
    const run = (months) => L.combine({ loans, cash: s.cash, rate: s.rate, months, closePct: s.closePct, charges, sideRate: s.sideRate });
    const c = run(s.months), less = c.monthlySaving >= 0, cheaper = c.extraCost <= 0, flat = Math.abs(c.monthlySaving) < 100;
    const big = flat ? t('c_same') : t(less ? 'c_less' : 'c_more', { x: inr(Math.abs(c.monthlySaving)) });
    const good = less || flat;
    const tail = t(cheaper ? (good ? 'and_less' : 'but_less') : good ? 'but_more' : 'and_more', { x: inr(Math.abs(c.extraCost)) });
    let cap = 0;
    if (!cheaper) for (let n = s.months - 1; n >= 3 && !cap; n--) if (run(n).extraCost <= 0) cap = n;
    const advice = cheaper ? (good ? note(t('comb_good'), 'good') : '') : `<div class="note warn"><p>${esc(t(good ? 'comb_why' : 'comb_bad'))}</p><p>${esc(cap ? t('comb_cap', { t: span(cap) }) : t('comb_none'))}</p>${cap ? `<button type="button" class="btn" id="cap" data-cap="${cap}">${esc(t('comb_apply', { t: span(cap) }))}</button>` : ''}</div>`;
    const ltv = s.car ? (100 * c.principal) / s.car : 0;
    const pair = (title, a, b) => { const m = Math.max(a, b); return `<div class="blk"><h2>${esc(title)}</h2><div class="rows">${barRow(t('keep'), inr(a), [{ v: a, c: 'var(--c2)' }], m)}${barRow(t('one'), inr(b), [{ v: b, c: 'var(--c1)' }], m)}</div></div>`; };
    draw = () => {};
    return {
      peek: [t('one'), flat ? inr(c.newEmi) : big],
      html: slab(s.cash ? t('comb_sub2', { p: inr(c.principal), c: inr(s.cash) }) : t('comb_sub', { p: inr(c.principal) }), big, tail, [[t('payment'), inr(c.newEmi)], [t('months'), span(s.months)], [t('total_int'), inr(c.oneTotal - c.principal)]], true)
        + advice + pair(t('c_monthly'), c.keepEmi, c.newEmi) + pair(t('c_total'), c.keepTotal, c.oneTotal)
        + `<div class="blk"><h2>${esc(t('breakup'))}</h2><dl class="list">${[[t('b_old'), c.balance], [t('b_fee'), c.closing], [t('b_cash'), s.cash], [t('b_pf'), charges]].filter((r) => r[1] > 0.5).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(inr(v))}</dd></div>`).join('')}</dl></div>`
        + (ltv ? note(t(ltv > 200 ? 'ltv_hi' : 'ltv', { p: num(ltv) }), ltv > 200 ? 'warn' : '') : '')
        + `<div class="acts">${wa(t('wa_comb', { p: inr(c.principal), t: span(s.months), n: loans.length, c: inr(s.cash) }))}</div>`,
    };
  },
  safe() {
    const s = S.safe;
    if (!s.income || !s.months) return problem('bad_empty');
    const a = L.affordable({ income: s.income, currentEmis: s.emis, expenses: s.expenses, rate: s.rate, months: s.months });
    const ok = a.safe >= 500, safe = ok ? a.safe : 0;
    const parts = [[t('s_exp'), s.expenses, 'var(--c3)'], [t('s_cur'), s.emis, 'var(--c1)'], [t('s_new'), safe, 'var(--c2)'], [t('s_left'), Math.max(0, s.income - s.expenses - s.emis - safe), 'var(--edge)']];
    const whole = parts.reduce((x, p) => x + p[1], 0);
    draw = () => {};
    return {
      peek: ok ? [t('r_safe'), inr(safe)] : [t('nav_safe'), t('safe_zero')],
      html: (ok ? slab(t('r_safe'), inr(safe), t('safe_sub', { p: inr(a.safeLoan), r: pct(s.rate), t: span(s.months) })) : slab(t('nav_safe'), t('safe_zero'), t('safe_zero_sub'), null, true))
        + `<div class="blk"><h2>${esc(t('ch_income'))}</h2><div class="track" style="height:26px" aria-hidden="true">${parts.filter((p) => p[1] > 0).map((p) => `<i style="width:${(100 * p[1]) / whole}%;background:${p[2]}"></i>`).join('')}</div><dl class="list">${parts.map((p) => `<div><dt class="key"><span><i style="background:${p[2]}"></i>${esc(p[0])}</span></dt><dd>${esc(inr(p[1]))}</dd></div>`).join('')}</dl></div>`
        + (a.max - a.safe > 500 && ok ? note(t('stretched_note', { e: inr(a.max), p: inr(a.maxLoan), s: Math.round((100 * (a.max + s.emis)) / s.income) }), 'warn') : '')
        + (ok ? `<div class="blk"><h2>${esc(t('by_tenure'))}</h2><dl class="list">${[12, 36, 60, 84, 120, 180, 240].map((n) => `<div><dt>${esc(span(n))}</dt><dd>${esc(inr(L.loanFor(safe, s.rate, n)))}</dd></div>`).join('')}</dl></div>` : '')
        + `<div class="acts">${ok ? btn('use', t('use_emi'), 'main') + wa(t('wa_safe', { p: inr(Math.round(a.safeLoan / 1000) * 1000), e: inr(safe) })) : btn('combine', t('go_combine'), 'main')}</div><p class="sub">${esc(t('rule'))}</p>`,
      safe, loan: a.safeLoan,
    };
  },
};

/* ---------- rendering ---------- */
let result = {}, liveTimer;
function renderResults() {
  const active = document.activeElement?.closest?.('#results') ? document.activeElement.id : '';
  const tall = document.querySelector('.tall')?.scrollTop;
  hideTip();
  result = RESULTS[S.tool]();
  $('results').innerHTML = result.html;
  if (!last.bad || S.tool !== 'emi') draw();
  if (active) $(active)?.focus({ preventScroll: true });
  if (tall && $('sched')) document.querySelector('.tall').scrollTop = tall;
  $('peek').firstElementChild.textContent = result.peek[0];
  $('peek').lastElementChild.textContent = result.peek[1];
  $('note').textContent = S.touched[S.tool] ? '' : t('example');
  $('note').hidden = !!S.touched[S.tool];
  watch.disconnect(); watch.observe($('slab'));
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { $('live').textContent = result.peek.join(': '); }, 900);
  persist();
}
function renderInputs() {
  const id = document.activeElement?.id;
  for (const k of Object.keys(F)) delete F[k];
  $('inputs').innerHTML = FORMS[S.tool]();
  syncAll();
  if (id && document.activeElement !== $(id)) $(id)?.focus({ preventScroll: true });
}
function render() {
  document.documentElement.lang = getLang();
  $('nav').innerHTML = Object.entries(TOOLS).map(([k, h]) => `<a href="#${h}"${k === S.tool ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg><span>${esc(t('nav_' + k))}</span></a>`).join('');
  $('nav').setAttribute('aria-label', t('theme_nav'));
  $('q').textContent = t('q_' + S.tool);
  $('lang').textContent = t('lang_btn'); $('lang').lang = getLang() === 'hi' ? 'en' : 'hi';
  $('reset').textContent = t('reset'); $('saved-label').textContent = t('saved');
  $('legal').textContent = t('legal'); $('privacy').innerHTML = `${esc(t('privacy'))} <a href="privacy.html">${esc(t('privacy_link'))}</a>`;
  badge(); renderInputs(); renderResults();
}
function badge() { $('saved-count').hidden = !S.saved.length; $('saved-count').textContent = S.saved.length; }
const watch = new IntersectionObserver(([e]) => { $('peek').hidden = e.isIntersecting; }, { rootMargin: '-60px 0px -120px' });
let drawnAt = 0;
const resize = new ResizeObserver(() => { const w = $('results').clientWidth; if (w !== drawnAt) { drawnAt = w; if ($('plot')) draw(); }
  // Sticky beside a long form: a tall result sticks by its bottom edge, so all of it stays reachable.
  $('results').style.setProperty('--top', `${Math.min(125, innerHeight - $('results').offsetHeight - 20)}px`);
});

function toast(text, action) {
  const el = $('toast');
  el.innerHTML = `<span>${esc(text)}</span>${action ? `<button type="button" class="link" id="toast-act">${esc(action[0])}</button>` : ''}`;
  el.hidden = false;
  if (action) $('toast-act').onclick = () => { el.hidden = true; action[1](); };
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 5000);
}
function go(tool) {
  if (location.hash === '#' + TOOLS[tool]) route(); else location.hash = TOOLS[tool];
}
function route() {
  const tool = Object.keys(TOOLS).find((k) => '#' + TOOLS[k] === location.hash);
  if (!tool && location.hash) return;
  const changed = (tool || 'emi') !== S.tool;
  S.tool = tool || S.tool;
  render();
  if (changed) scrollTo(0, 0);
}

/* ---------- saved loans ---------- */
function status(l) {
  const paid = Math.max(0, Math.min(l.months, thisMonth() - l.start));
  return { paid, left: l.months - paid, balance: paid >= l.months ? 0 : L.balanceAfter(l.principal, l.rate, l.payment, paid), started: thisMonth() >= l.start };
}
function renderSaved() {
  $('saved').innerHTML = `<div class="dlg"><div class="head"><h2 id="saved-title">${esc(t('saved'))}</h2><button type="button" class="btn" data-shut>${esc(t('close'))}</button></div>${S.saved.length ? '' : `<p>${esc(t('no_saved'))}</p>`}${S.saved.map((l) => {
    const s = status(l);
    return `<div class="item"><div class="item-top"><div class="box txt"><input id="n-${l.id}" data-name="${l.id}" maxlength="40" value="${esc(l.name)}" aria-label="${esc(t('save_name'))}"></div></div>
      <dl class="list"><div><dt>${esc(t('owed'))}</dt><dd>${esc(s.balance ? inr(s.balance) : t('done'))}</dd></div><div><dt>${esc(t('payment'))}</dt><dd>${esc(inr(l.payment))}</dd></div><div><dt>${esc(t('free_on'))}</dt><dd>${esc(when(l.start + l.months - 1))}</dd></div></dl>
      <div class="prog"><i style="width:${(100 * s.paid) / l.months}%"></i></div><p class="hint">${esc(s.started ? t('paid_n', { a: s.paid, b: l.months }) : t('not_started', { d: when(l.start) }))}</p>
      <div class="acts">${s.balance ? `<button type="button" class="btn main" data-plan="${l.id}">${esc(t('plan_close'))}</button>` : ''}<button type="button" class="btn" data-del="${l.id}">${esc(t('del'))}</button></div></div>`;
  }).join('')}</div>`;
}

/* ---------- events ---------- */
$('inputs').addEventListener('submit', (e) => e.preventDefault());
$('inputs').addEventListener('input', (e) => {
  const { k, slide } = e.target.dataset;
  if (k) set(k, read(k, e.target.value));
  else if (slide) set(slide, fromSlider(F[slide], e.target.value));
  else return;
  syncAll(k);
  renderResults();
});
$('inputs').addEventListener('change', (e) => {
  const { k, start } = e.target.dataset;
  if (k) sync(k);
  if (start) { set('emi.start', +$('start-y').value * 12 + +$('start-m').value); renderResults(); }
});
/** Carry the solved number over, so switching what to find never loses the loan. */
function keepSolved() {
  const x = emiResult(), s = S.emi;
  if (x.bad) return;
  s.amount = Math.round(x.p); s.payment = Math.round(x.e); s.months = x.n;
  if (s.find === 'rate') { s.rate = +x.r.toFixed(2); s.kind = 'reducing'; }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.set === 'unit') { S.unit = d.val; renderInputs(); persist(); }
  else if (d.set === 'sched') { S.sched = d.val; renderResults(); }
  else if (d.set) {
    if (d.set === 'emi.find') keepSolved();
    if (d.set.endsWith('.kind') && S.tool === 'compare') {
      const o = get(d.set.slice(0, -5)), r = L.offer({ principal: S.compare.amount, months: o.months, kind: o.kind, value: o.value });
      if (d.val !== o.kind && (d.val === 'emi' || o.kind === 'emi')) o.value = d.val === 'emi' ? Math.round(r.emi) : +(r.rate ?? 15).toFixed(2);
    }
    set(d.set, d.val); renderInputs(); renderResults();
  } else if (d.type) {
    const c = TYPES[d.type], s = S.emi;
    Object.assign(s, { type: d.type, amount: c.amount, rate: c.rate, months: c.months, fee: c.fee, other: 0, kind: 'reducing', payment: Math.round(L.emi(c.amount, c.rate, c.months)) });
    renderInputs(); renderResults();
  } else if (d.rise) { S.emi.rise = +d.rise; renderResults(); }
  else if (d.add) {
    if (d.add === 'offer') { S.compare.offers.push({ name: '', kind: 'reducing', value: 14, months: S.compare.offers[0].months, fee: 1, other: 0 }); }
    else S.combine.loans.push({ name: '', balance: 0, emi: 0, months: 0 });
    S.touched[S.tool] = true;
    renderInputs(); renderResults();
    const items = $('inputs').querySelectorAll('.item');
    items[items.length - 1].querySelector('input').focus();
  } else if (d.rm) {
    const cut = d.rm.lastIndexOf('.'), list = get(d.rm.slice(0, cut)), i = +d.rm.slice(cut + 1), [gone] = list.splice(i, 1);
    S.touched[S.tool] = true;
    renderInputs(); renderResults();
    toast(`${t('remove')}: ${d.rm.startsWith('compare') ? offerName(gone, i) : loanName(gone, i)}`, [t('undo'), () => { list.splice(i, 0, gone); renderInputs(); renderResults(); }]);
  } else if (d.idea) { set('close.' + d.idea, +d.v); if (d.idea === 'lump') S.close.lumpAt = 12; syncAll(); renderResults(); }
  else if (d.cap) { set('combine.months', +d.cap); if (+d.cap % 12) S.unit = 'm'; renderInputs(); renderResults(); }
  else if (d.act) ACTIONS[d.act]?.();
  else if (d.plan) {
    const l = S.saved.find((x) => x.id === d.plan), s = status(l);
    Object.assign(S.close, { amount: Math.round(s.balance), rate: +l.rate.toFixed(3), months: s.left }); S.touched.close = true;
    $('saved').close(); go('close');
  } else if (d.del) {
    const i = S.saved.findIndex((x) => x.id === d.del), [gone] = S.saved.splice(i, 1);
    renderSaved(); badge(); persist();
    // The toast sits behind a modal dialog, so close it to keep Undo reachable.
    $('saved').close();
    toast(t('deleted'), [t('undo'), () => { S.saved.splice(i, 0, gone); badge(); persist(); }]);
  } else if ('shut' in d) $('saved').close();
});
const ACTIONS = {
  save() {
    S.saved.unshift({ id: Date.now().toString(36), name: `${t(S.emi.type)} ${words(last.p)}`.trim(), principal: last.p, rate: last.r, payment: last.e, months: last.n, start: S.emi.start });
    badge(); persist();
    toast(t('saved_ok'), [t('open'), openSaved]);
  },
  plan() {
    Object.assign(S.close, { amount: Math.round(last.p), rate: +last.r.toFixed(3), months: last.n });
    S.touched.close = true; go('close');
  },
  use() {
    Object.assign(S.emi, { find: 'emi', kind: 'reducing', amount: Math.round(result.loan / 1000) * 1000, rate: S.safe.rate, months: S.safe.months });
    S.touched.emi = true; go('emi');
  },
  combine() { go('combine'); },
  print() { window.print(); },
  async copy() {
    const rows = [[t('c_when'), t('c_paid'), t('c_prin'), t('c_int'), t('c_bal')], ...scheduleRows(last.plan, S.emi.start).map((r) => [r[0], ...r.slice(1).map((v) => Math.round(v))])];
    try { await navigator.clipboard.writeText(rows.map((r) => r.join('\t')).join('\n')); toast(t('copied')); } catch { toast(t('copy_fail')); }
  },
};
function openSaved() { renderSaved(); if (!$('saved').open) $('saved').showModal(); }
$('open-saved').onclick = openSaved;
$('saved').addEventListener('click', (e) => { if (e.target === $('saved')) $('saved').close(); });
$('saved').addEventListener('input', (e) => {
  const l = S.saved.find((x) => x.id === e.target.dataset.name);
  if (l) { l.name = e.target.value; persist(); }
});
$('lang').onclick = () => { S.lang = getLang() === 'hi' ? 'en' : 'hi'; setLang(S.lang); render(); };
$('reset').onclick = () => {
  const old = clone(S[S.tool]), tool = S.tool;
  S[tool] = defaults()[tool]; S.touched[tool] = false; render();
  toast(t('reset'), [t('undo'), () => { S[tool] = old; S.touched[tool] = true; render(); }]);
};
$('results').addEventListener('toggle', (e) => {
  if (e.target.id !== 'sched' || !!S.open.sched === e.target.open) return;
  S.open.sched = e.target.open; renderResults();
}, true);
addEventListener('scroll', hideTip, { passive: true });
addEventListener('hashchange', route);

/* ---------- start ---------- */
function start(data) {
  try { load(JSON.parse(localStorage.getItem(KEY))); } catch { /* first visit or storage off */ }
  if (data) load(data);
  route(); resize.observe($('results'));
}
const hot = window.claude?.hot;
hot?.snapshot(() => clone(S));
if (hot?.ready) hot.ready(start); else start(hot?.data);
if ('serviceWorker' in navigator && !framed && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
