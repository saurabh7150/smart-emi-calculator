/**
 * Loan maths for the Bada Finance smart EMI calculator.
 * Pure functions, no DOM. Rates are in % per year, tenures in months.
 */

export const MAX_MONTHS = 600;

/** Monthly EMI on a reducing balance. */
export function emi(principal, rate, months) {
  if (!(principal > 0) || !(months > 0)) return 0;
  const r = rate / 1200;
  if (r === 0) return principal / months;
  return (principal * r) / -Math.expm1(-months * Math.log1p(r));
}

/** Largest loan an EMI can repay. */
export function loanFor(payment, rate, months) {
  if (!(payment > 0) || !(months > 0)) return 0;
  const r = rate / 1200;
  if (r === 0) return payment * months;
  return (payment * -Math.expm1(-months * Math.log1p(r))) / r;
}

/** Months needed to repay; Infinity when the EMI does not cover the interest. */
export function monthsFor(principal, rate, payment) {
  if (!(principal > 0)) return 0;
  if (!(payment > 0)) return Infinity;
  const r = rate / 1200;
  if (r === 0) return Math.ceil(principal / payment - 1e-9);
  if (payment <= principal * r) return Infinity;
  return Math.ceil(-Math.log(1 - (principal * r) / payment) / Math.log1p(r) - 1e-7);
}

/** EMI when interest is charged on the full loan for the full tenure. */
export function flatEmi(principal, flatRate, months) {
  if (!(principal > 0) || !(months > 0)) return 0;
  return (principal * (1 + (flatRate * months) / 1200)) / months;
}

/**
 * Yearly rate (monthly IRR x 12) at which `payment` for `months` repays `received`.
 * Returns null when the payments do not even return the money received.
 */
export function rateFor(received, payment, months) {
  if (!(received > 0) || !(payment > 0) || !(months > 0)) return null;
  const total = payment * months;
  if (total < received * (1 - 1e-6)) return null;
  if (total <= received * (1 + 1e-9)) return 0;
  let lo = 0;
  let hi = 1200;
  if (emi(received, hi, months) < payment) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (emi(received, mid, months) < payment) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Make any quote comparable.
 * kind: 'reducing' | 'flat' (value = % a year) or 'emi' (value = rupees a month).
 * charges are deducted from the loan before it is paid out.
 */
export function offer({ principal, months, kind = 'reducing', value, charges = 0 }) {
  const payment =
    kind === 'emi' ? value : kind === 'flat' ? flatEmi(principal, value, months) : emi(principal, value, months);
  const inHand = principal - charges;
  const totalPaid = payment * months;
  return {
    emi: payment,
    rate: kind === 'reducing' ? value : rateFor(principal, payment, months),
    apr: rateFor(inHand, payment, months),
    inHand,
    interest: totalPaid - principal,
    charges,
    totalPaid,
    cost: totalPaid - inHand,
  };
}

/**
 * Month-by-month repayment.
 * extra: added every month. stepUp: % rise in the EMI every 12 months.
 * lumps: [{ month, amount }], paid straight after that month's EMI.
 * feePct: charge on every prepaid rupee.
 */
export function schedule({ principal, rate, payment, extra = 0, stepUp = 0, lumps = [], feePct = 0 }) {
  const r = rate / 1200;
  const rows = [];
  let balance = principal;
  let interest = 0;
  let fees = 0;
  for (let month = 1; balance > 0.005 && month <= MAX_MONTHS; month++) {
    const due = balance * r;
    const normal = payment * Math.pow(1 + stepUp / 100, Math.floor((month - 1) / 12));
    const paid = Math.min(normal, balance + due);
    balance += due - paid;
    const lump = lumps.reduce((sum, l) => sum + (l.month === month ? l.amount : 0), 0);
    const pre = Math.min(Math.max(balance, 0), extra + lump);
    balance -= pre;
    if (balance < 0.005) balance = 0;
    interest += due;
    fees += (pre * feePct) / 100;
    rows.push({ month, paid, extra: pre, interest: due, principal: paid - due + pre, balance });
  }
  const finished = !(balance > 0);
  return { rows, months: finished ? rows.length : Infinity, interest, fees, finished };
}

/** Balance left after a number of EMIs have been paid. */
export function balanceAfter(principal, rate, payment, paidMonths) {
  if (paidMonths <= 0) return principal;
  const r = rate / 1200;
  const growth = Math.pow(1 + r, paidMonths);
  const left = r === 0 ? principal - payment * paidMonths : principal * growth - (payment * (growth - 1)) / r;
  return left < 0.5 ? 0 : left;
}

/** Effect of a floating-rate change: keep the tenure, or keep the EMI. */
export function rateChange(principal, rate, months, change) {
  const now = emi(principal, rate, months);
  const next = Math.max(0, rate + change);
  const newMonths = monthsFor(principal, next, now);
  const newEmi = emi(principal, next, months);
  return { rate: next, emi: newEmi, emiChange: newEmi - now, months: newMonths, monthsChange: newMonths - months };
}

/**
 * One new loan that closes the current ones, against keeping them.
 * loans: [{ balance, emi, months }]. cash: extra money wanted now.
 * Keeping the loans means the extra cash comes from a separate loan at sideRate.
 */
export function combine({ loans, cash = 0, rate, months, closePct = 0, charges = 0, sideRate, sideMonths = months }) {
  const balance = loans.reduce((s, l) => s + l.balance, 0);
  const closing = (balance * closePct) / 100;
  const principal = balance + closing + charges + cash;
  const newEmi = emi(principal, rate, months);
  const sideEmi = emi(cash, sideRate, sideMonths);
  const currentEmi = loans.reduce((s, l) => s + l.emi, 0);
  const keepTotal = loans.reduce((s, l) => s + l.emi * l.months, 0) + sideEmi * sideMonths;
  const oneTotal = newEmi * months;
  return {
    balance, closing, principal, newEmi, sideEmi, currentEmi,
    keepEmi: currentEmi + sideEmi,
    monthlySaving: currentEmi + sideEmi - newEmi,
    keepTotal, oneTotal,
    extraCost: oneTotal - keepTotal,
    keepMonths: Math.max(0, ...loans.map((l) => l.months), cash > 0 ? sideMonths : 0),
    months,
  };
}

/** Shares of monthly take-home pay that go to EMIs. */
export const LIMITS = { comfortable: 0.35, stretched: 0.5 };

/** EMI room and loan size from income. `after` is what is left once expenses and all EMIs are paid. */
export function affordable({ income, currentEmis = 0, expenses = 0, rate, months }) {
  const left = income - expenses - currentEmis;
  const cap = (share) => Math.max(0, Math.min(income * share - currentEmis, left));
  const safe = cap(LIMITS.comfortable);
  const max = cap(LIMITS.stretched);
  return {
    safe, max,
    safeLoan: loanFor(safe, rate, months),
    maxLoan: loanFor(max, rate, months),
    share: income > 0 ? currentEmis / income : 0,
    after: left - safe,
  };
}
