import test from 'node:test';
import assert from 'node:assert/strict';
import * as e from '../www/js/engine.js';

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

test('EMI matches the textbook formula', () => {
  for (const [p, r, n] of [[1e6, 10, 120], [5e5, 15.5, 60], [5e6, 8.5, 240]]) {
    const i = r / 1200, g = (1 + i) ** n;
    near(e.emi(p, r, n), (p * i * g) / (g - 1), 1e-6);
  }
  near(e.emi(1e6, 10, 120), 13215.07);
});
test('zero-interest loans', () => {
  near(e.emi(12000, 0, 12), 1000);
  assert.equal(e.monthsFor(12000, 0, 1000), 12);
  near(e.rateFor(12000, 1000, 12), 0);
});
test('EMI, loan amount, tenure and rate undo each other', () => {
  for (const p of [5e4, 1e6, 3e7]) for (const r of [1, 8.5, 15.5, 36]) for (const n of [6, 60, 360]) {
    const m = e.emi(p, r, n);
    near(e.loanFor(m, r, n), p, p * 1e-8);
    assert.equal(e.monthsFor(p, r, m), n);
    if (r * n < 12000) near(e.rateFor(p, m, n), r, 1e-4);
  }
});
test('flat quotes convert to the reducing rate with the same EMI', () => {
  for (const f of [7, 9.5, 10]) for (const n of [12, 36, 60]) {
    const o = e.offer({ principal: 5e5, months: n, kind: 'flat', value: f });
    near(e.emi(5e5, o.rate, n), o.emi, 1e-4);
    assert.ok(o.rate > f * 1.5 && o.rate < f * 2);
  }
});
test('charges raise the APR above the rate; none leaves it equal', () => {
  near(e.offer({ principal: 5e5, months: 60, value: 15 }).apr, 15, 1e-5);
  const o = e.offer({ principal: 5e5, months: 60, value: 15, charges: 15000 });
  assert.ok(o.apr > 16 && o.apr < 17);
  near(o.cost, o.interest + 15000, 1e-6);
  near(e.emi(o.inHand, o.apr, 60), o.emi, 1e-4);
});
test('an EMI too small to repay the loan has no rate', () => {
  assert.equal(e.offer({ principal: 1e5, months: 12, kind: 'emi', value: 5000 }).rate, null);
});
test('schedule repays exactly the principal and ends at zero', () => {
  const p = 5e5, m = e.emi(p, 15.5, 60), s = e.schedule({ principal: p, rate: 15.5, payment: m });
  assert.equal(s.months, 60);
  near(s.rows.reduce((a, x) => a + x.principal, 0), p, 0.02);
  near(s.interest, m * 60 - p, 0.05);
  assert.equal(s.rows.at(-1).balance, 0);
  near(s.rows[23].balance, e.balanceAfter(p, 15.5, m, 24), 0.01);
});
test('every kind of prepayment shortens the loan and saves interest', () => {
  const base = { principal: 5e6, rate: 8.5, payment: e.emi(5e6, 8.5, 240) };
  const plain = e.schedule(base);
  for (const x of [{ extra: 5000 }, { stepUp: 5 }, { lumps: [{ month: 24, amount: 3e5 }] }]) {
    const s = e.schedule({ ...base, ...x });
    assert.ok(s.finished && s.months < plain.months && s.interest < plain.interest);
    near(s.rows.reduce((a, r) => a + r.principal, 0), 5e6, 0.05);
  }
});
test('a lump sum bigger than the balance never overpays', () => {
  const s = e.schedule({ principal: 1e5, rate: 12, payment: 9000, lumps: [{ month: 2, amount: 9e6 }], feePct: 2 });
  assert.equal(s.months, 2);
  near(s.fees, s.rows[1].extra * 0.02);
  near(s.rows.reduce((a, r) => a + r.paid + r.extra, 0), 1e5 + s.interest);
});
test('an EMI below the interest never finishes, unless later payments rescue it', () => {
  assert.equal(e.monthsFor(1e6, 24, 15000), Infinity);
  assert.equal(e.schedule({ principal: 1e6, rate: 24, payment: 15000 }).finished, false);
  assert.equal(e.schedule({ principal: 1e6, rate: 24, payment: 15000, stepUp: 20 }).finished, true);
});
test('rate rises lift the EMI or the tenure', () => {
  const c = e.rateChange(5e6, 8.5, 240, 1);
  assert.ok(c.emiChange > 0 && c.monthsChange > 0);
  assert.equal(e.rateChange(5e6, 8.5, 360, 5).months, Infinity);
  near(e.rateChange(5e6, 8.5, 240, 0).emiChange, 0);
});
test('combining: totals add up and a longer tenure can cost more', () => {
  const loans = [{ balance: 3e5, emi: 11000, months: 33 }, { balance: 1e5, emi: 9500, months: 12 }];
  const c = e.combine({ loans, cash: 2e5, rate: 15.5, months: 60, closePct: 4, charges: 5000, sideRate: 18 });
  near(c.principal, 6e5 + 16000 + 5000);
  near(c.keepEmi, 20500 + e.emi(2e5, 18, 60));
  near(c.keepTotal, 11000 * 33 + 9500 * 12 + e.emi(2e5, 18, 60) * 60);
  assert.ok(c.monthlySaving > 0 && c.extraCost > 0);
});
test('safe EMI respects income share, current EMIs and expenses', () => {
  const a = e.affordable({ income: 1e5, currentEmis: 10000, expenses: 40000, rate: 12, months: 60 });
  near(a.safe, 25000); near(a.max, 40000); near(a.after, 25000);
  assert.equal(e.affordable({ income: 3e4, currentEmis: 2e4, rate: 12, months: 60 }).safe, 0);
  near(e.affordable({ income: 1e5, expenses: 9e4, rate: 12, months: 60 }).safe, 10000);
});
