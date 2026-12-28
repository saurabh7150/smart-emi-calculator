// Reads the page inside the app through the web view's debugging port, for up to 90 seconds.
const ask = (url, expression) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url);
  const timer = setTimeout(() => { ws.close(); reject(new Error('no answer from the web view')); }, 8000);
  ws.onerror = () => { clearTimeout(timer); reject(new Error('could not connect to the web view')); };
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id !== 1) return;
    clearTimeout(timer); ws.close(); resolve(d.result?.result?.value);
  };
});
const page = `JSON.stringify({ url: location.href, title: document.title, heading: document.querySelector('#q')?.innerText, emi: document.querySelector('#slab .big')?.innerText, browser: navigator.userAgent })`;
let last;
const end = Date.now() + 90000;
while (Date.now() < end) {
  try {
    const targets = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(8000) })).json();
    const target = targets.find((t) => t.type === 'page');
    last = target ? await ask(target.webSocketDebuggerUrl, page) : 'no page in the web view yet';
    const seen = target && JSON.parse(last);
    if (/₹\s?[\d,]+/.test(seen?.emi ?? '')) { console.log(last); process.exit(0); }
  } catch (e) { last = `${e.message}${e.cause ? `: ${e.cause.message}` : ''}`; }
  await new Promise((r) => setTimeout(r, 3000));
}
console.log('Last answer:', last);
process.exit(1);
