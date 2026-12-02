/* Pages that replay market history must use only months that have data, and
   must not freeze at a gap. BLS skipped October 2025 CPI, and requiring every
   month of inflation froze the comparison pages and the long-run line at
   September 2025 for good. A missing month read as 0% (1 + null is 1) also put
   twenty-seven years of bond-free "80/20" into the compounding page. */
const fs = require('fs'), path = require('path');
const { setup, open, suite, ROOT } = require('./lib');
const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const ym = m => MON[+m.slice(4) - 1] + ' ' + m.slice(0, 4);
module.exports = async function () {
  const t = suite('history');
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'returns.json'), 'utf8'));
  const M = d.months, S = d.series;
  const has = (k, i) => typeof S[k][i] === 'number';
  const lastWith = keys => { for (let i = M.length - 1; i >= 0; i--) if (keys.every(k => has(k, i))) return M[i]; };
  const firstWith = keys => M.find((m, i) => keys.every(k => has(k, i)));

  /* the data file itself */
  Object.keys(S).forEach(k => {
    t.ok(S[k].length === M.length, k + ' length ' + S[k].length + ' vs ' + M.length + ' months');
    t.ok(S[k].every(v => v === null || (typeof v === 'number' && isFinite(v) && v > -1 && v < 2)), k + ' has a value outside -100%..+200%');
  });

  const stocksBonds = lastWith(['US', 'BOND']);
  const env = await setup();

  /* compounding: windows start when bonds start and run to the last real month */
  let page = await open(env, 'compounding.html', { settle: 1500 });
  const lead = await page.evaluate(() => { const e = [...document.querySelectorAll('p,div')].find(x => /run through every starting month/.test(x.textContent) && x.children.length < 3); return e ? e.textContent : ''; });
  t.ok(lead.indexOf('from ' + ym(firstWith(['US', 'BOND']))) > -1, 'compounding windows should start ' + ym(firstWith(['US', 'BOND'])) + ': ' + lead.slice(0, 120));
  const hist = await page.$eval('#histLine', e => e.textContent);
  t.ok(hist.indexOf('to ' + stocksBonds.slice(0, 4)) > -1, 'compounding long-run line should run to ' + stocksBonds.slice(0, 4) + ': ' + hist);
  t.ok(page.errs.length === 0, 'compounding errors ' + page.errs);
  await page.done();

  page = await open(env, 'savings.html', { settle: 1500 });
  const sv = await page.$eval('#histLine', e => e.textContent).catch(() => '');
  t.ok(sv.indexOf('to ' + stocksBonds.slice(0, 4)) > -1, 'savings long-run line should run to ' + stocksBonds.slice(0, 4) + ': ' + sv);
  await page.done();
  await env.close();

  /* comparison pages: every one ends at the last month its assets have, not at the CPI gap */
  const files = fs.readdirSync(path.join(ROOT, 'compare')).filter(f => f.endsWith('.html'));
  files.forEach(f => {
    const html = fs.readFileSync(path.join(ROOT, 'compare', f), 'utf8');
    const m = html.match(/class="sub">[^<]*? to ([A-Z][a-z]+ \d{4}),/);
    t.ok(m && m[1] === ym(lastWith(['US'])) || m && m[1] === ym(stocksBonds), f + ' ends ' + (m && m[1]) + ', data runs to ' + ym(stocksBonds));
  });
  return t.report();
};
if (require.main === module) module.exports().then(f => process.exit(f ? 1 : 0));
