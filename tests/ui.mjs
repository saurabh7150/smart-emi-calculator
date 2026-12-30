// Browser checks. Run "npx playwright install chromium" once first.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
let pw;
try { pw = await import('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const chromium = pw.chromium ?? pw.default.chromium;
const root = new URL('../www/', import.meta.url).pathname, shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (q, r) => {
  const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html'));
  try { const b = await readFile(f); r.setHeader('content-type', types[path.extname(f)] || ''); r.end(b); } catch { r.statusCode = 404; r.end(); }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
let failed = 0;
async function check(name, opts, fn) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opts });

  const page = await ctx.newPage(), errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  try { await page.goto(url); await page.waitForSelector('#slab'); await fn(page, ctx); assert.deepEqual(errors, []); console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ') + (errors.length ? '\n     page: ' + errors : '')); }
  await ctx.close();
}
const big = (p) => p.locator('#slab .big').innerText();
const tabs = ['emi', 'compare', 'close-early', 'combine', 'safe-emi'];
const jobs = [
  ['typing "5L" and lakh words', {}, async (p) => {
    await p.fill('#i-emi-amount', '10L'); assert.match(await p.innerText('#i-emi-amount-h'), /10 lakh/);
    await p.fill('#i-emi-rate', '10'); await p.fill('#i-emi-months', '10');
    assert.equal(await big(p), '₹13,215'); await p.locator('#i-emi-amount').blur(); assert.equal(await p.inputValue('#i-emi-amount'), '10,00,000');
  }],
  ['find amount, tenure and rate agree with the EMI', {}, async (p) => {
    await p.click('#g-emi-find-amount'); assert.ok(Math.abs(+(await big(p)).replace(/\D/g, '') - 500000) < 60);
    await p.click('#g-emi-find-months'); assert.match(await big(p), /^5 yrs/);
    await p.click('#g-emi-find-rate'); assert.match(await big(p), /^15\.\d/);
  }],
  ['flat rate shows its real rate', {}, async (p) => {
    await p.fill('#i-emi-rate', '9.5'); await p.click('[data-set="emi.kind"][data-val=flat]');
    assert.match(await p.innerText('.note.warn'), /9\.5% flat rate is really 16\.5%/);
  }],
  ['empty and impossible inputs explain themselves', {}, async (p) => {
    await p.fill('#i-emi-amount', ''); assert.match(await p.innerText('#slab'), /Fill in/);
    await p.fill('#i-emi-amount', '5L'); await p.click('#g-emi-find-months'); await p.fill('#i-emi-payment', '2000');
    assert.match(await p.innerText('#slab'), /never end/);
  }],
  ['compare: ranking, add, remove, undo, names are text', {}, async (p) => {
    await p.click('nav a[href="#compare"]'); assert.equal(await p.locator('tbody tr').count(), 3);
    await p.fill('#i-compare-offers-0-name', '<img src=x onerror=alert(1)>'); assert.equal(await p.locator('#results img').count(), 0);
    await p.click('#add-offer'); assert.equal(await p.locator('tbody tr').count(), 4);
    await p.click('#rm-offer-3'); assert.equal(await p.locator('tbody tr').count(), 3);
    await p.click('#toast-act'); assert.equal(await p.locator('tbody tr').count(), 4);
  }],
  ['close early: ideas apply', {}, async (p) => {
    await p.goto(url + '#close-early'); await p.fill('#i-close-extra', '0'); await p.fill('#i-close-step', '0');
    assert.match(await big(p), /Add an extra/); await p.click('#idea-step'); assert.equal(await p.inputValue('#i-close-step'), '5'); assert.match(await big(p), /yrs/);
  }],
  ['combine: honest headline and tenure tip', {}, async (p) => {
    await p.goto(url + '#combine'); assert.match(await p.innerText('#slab'), /less every month[\s\S]*in total/);
    await p.fill('#i-combine-months', '8'); assert.match(await p.innerText('#slab'), /but .* more in total/);
    if (await p.locator('#cap').count()) { await p.click('#cap'); assert.match(await p.innerText('#slab'), /less in total/); }
  }],
  ['safe EMI hands over to the EMI screen', {}, async (p) => {
    await p.goto(url + '#safe-emi'); assert.equal(await big(p), '₹20,000');
    await p.click('#act-use'); await p.waitForFunction(() => location.hash === '#emi'); assert.match(await big(p), /₹(19,9|20,0)/);
    await p.goto(url + '#safe-emi'); await p.fill('#i-safe-emis', '60000'); assert.match(await big(p), /No room/);
  }],
  ['save, reload, plan, delete, undo', {}, async (p) => {
    await p.click('#act-save'); await p.waitForTimeout(300); await p.reload(); assert.equal(await p.innerText('#saved-count'), '1');
    await p.click('#open-saved'); await p.click('[data-del]'); assert.ok(await p.locator('#saved-count').isHidden());
    await p.click('#toast-act'); await p.click('#open-saved'); await p.click('[data-plan]');
    await p.waitForFunction(() => location.hash === '#close-early'); assert.equal(await p.inputValue('#i-close-amount'), '5,00,000');
  }],
  ['schedule: 60 monthly rows, last balance 0', {}, async (p) => {
    await p.click('#sched summary'); await p.click('[data-set=sched][data-val=month]'); assert.equal(await p.locator('#sched tbody tr').count(), 60);
    assert.equal(await p.locator('#sched tbody tr:last-child td:last-child').innerText(), '0');
  }],
  ['store app: no WhatsApp or print button, privacy policy opens and returns', {}, async (p) => {
    assert.ok(await p.locator('.wa').count());
    await p.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true }; }); await p.reload(); await p.waitForSelector('#slab');
    for (const tab of tabs) { await p.goto(url + '#' + tab); await p.waitForTimeout(60); assert.equal(await p.locator('.wa, #act-print').count(), 0, tab); }
    await p.click('#privacy a'); assert.match(await p.innerText('h1'), /Privacy policy/);
    await p.click('text=Back to the calculator'); await p.waitForSelector('#slab');
  }],
  ['works offline after the first visit', {}, async (p, ctx) => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(400); await ctx.setOffline(true); await p.reload(); assert.match(await big(p), /₹/);
  }],
];
for (const [w, h, lang, scheme] of [[360, 740, 'en', 'light'], [360, 740, 'hi', 'light'], [390, 844, 'en', 'dark'], [768, 1024, 'en', 'light'], [1280, 860, 'en', 'light'], [1280, 860, 'hi', 'dark']]) {
  jobs.push([`layout ${w}px ${lang} ${scheme}`, { viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: 1 }, async (p) => {
    if (lang === 'hi') await p.click('#lang');
    for (const tab of tabs) {
      await p.goto(url + '#' + tab); await p.waitForTimeout(shots ? 500 : 60);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tab + ' scrolls sideways');
      const cut = await p.evaluate(() => [...document.querySelectorAll('button,.btn,nav span,.box input,.slab *,.row .top *')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline').map((e) => e.id || e.className || e.textContent.slice(0, 30)));
      assert.deepEqual(cut, [], tab + ' has clipped text');
      if (shots) await p.screenshot({ path: `${shots}/${w}-${lang}-${scheme}-${tab}.png`, fullPage: true });
    }
  }]);
}
await Promise.all([0, 1, 2, 3].map(async () => { let j; while ((j = jobs.shift())) await check(...j); }));
await browser.close(); server.close();
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
