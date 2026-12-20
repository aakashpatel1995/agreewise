// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// End-to-end test: loads the real extension into Chrome, clicks its toolbar
// icon on a local fixture site, and checks what the side panel shows.
// Run with: npm run test:e2e
import puppeteer from 'puppeteer';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { startServer } from './server.mjs';

const extensionPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : detail}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { server, origin } = await startServer();
const browser = await puppeteer.launch({
  headless: true,
  pipe: true,
  enableExtensions: [extensionPath],
  // adobe.com is pointed at the local test server, to check the breach card on a listed site.
  args: ['--window-size=1400,900', '--host-resolver-rules=MAP adobe.com 127.0.0.1'],
});

try {
  const workerTarget = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'), { timeout: 15000 });
  const extensionId = new URL(workerTarget.url()).host;
  const extension = (await browser.extensions()).get(extensionId);

  const page = await browser.newPage();
  await page.goto(origin + '/', { waitUntil: 'load' });

  // Click the toolbar icon: grants activeTab for this tab and opens the side panel.
  // The simulated click is occasionally lost while the test browser is still starting, so try a few times.
  let panelTarget;
  for (let attempt = 0; attempt < 4 && !panelTarget; attempt++) {
    await page.triggerExtensionAction(extension);
    panelTarget = await browser.waitForTarget((t) => t.url().endsWith('panel.html'), { timeout: 4000 }).catch(() => null);
  }
  if (!panelTarget) throw new Error('the side panel did not open');
  const panel = await panelTarget.asPage();
  const errors = [];
  panel.on('pageerror', (e) => errors.push(String(e)));
  panel.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await panel.waitForSelector('#report:not([hidden])', { timeout: 10000 }).catch(async () => {
    console.log('panel never showed a report:', errors.join(' | '), await panel.evaluate(() => document.body.innerText));
    throw new Error('panel did not load');
  });
  await sleep(300);

  const text = () => panel.evaluate(() => document.body.innerText);
  const names = () => panel.$$eval('.item-name', (els) => els.map((e) => e.firstChild.textContent));
  let t = await text();
  let n = await names();
  console.log('   items seen:', n.join(', '));

  check('panel shows the site', t.includes('localhost'), t);
  check('panel shows the installed version', (await panel.$eval('#version', (e) => e.textContent)) === 'v' + JSON.parse((await import('node:fs')).readFileSync(path.join(extensionPath, 'manifest.json'), 'utf8')).version);
  check('no update button when there is no update', await panel.$eval('#update', (e) => e.hidden));
  check('lists cookies and storage keys', ['_ga', 'mystery_cookie', 'cart', '_hjSessionUser_123'].every((x) => n.includes(x)), n.join(','));
  // Details are collapsed, so read the full text rather than only what is visible.
  // The fixture asks for 2 years; Chrome caps every cookie at 400 days.
  const gaRow = await panel.$$eval('details li', (els) => els.map((e) => e.textContent).find((x) => x.startsWith('_ga')) ?? '');
  check('explains a known cookie from the database', gaRow.includes('Google') && gaRow.includes('kept 13 months'), gaRow);
  check('groups by category with plain labels', t.includes('Measuring visitors') && t.includes('Purpose unknown'), t);
  console.log('   HttpOnly cookie visible with activeTab only:', n.includes('sessionid'));
  check('first look shows no "new" line', await panel.$eval('#stored-new', (e) => e.hidden));

  // "Accept" the fixture banner, then check again.
  await page.click('#accept');
  await panel.click('#recheck');
  await sleep(500);
  t = await text();
  check('after accepting, new marketing cookies are reported', /2 new since you opened this panel: 2 advertising and tracking\./.test(t), t);
  check('new items are badged', (await panel.$$eval('.badge-new', (els) => els.length)) === 2);

  // ---- How long, and one-click remove ----
  check('says how long things are kept', /longest-lived cookie \(_ga\) is kept for 13 months/.test(t) && /with no end date/.test(t), t);
  await panel.click('#remove-tracking');
  await panel.waitForSelector('#remove-note:not([hidden])', { timeout: 8000 }).catch(() => {});
  n = await names();
  check('one click removes tracking items and keeps the rest', !n.includes('_ga') && !n.includes('_fbp') && n.includes('mystery_cookie') && n.includes('cart'), n.join(','));
  check('the page really lost them', await page.evaluate(() => !document.cookie.includes('_ga=') && localStorage.getItem('cart') !== null));
  await panel.click('#remove-all');
  check('removing everything asks for a second click', (await panel.$eval('#remove-all', (e) => e.textContent)).includes('Click again') && (await page.evaluate(() => localStorage.getItem('cart') !== null)));
  await panel.click('#remove-all');
  await panel.waitForFunction(() => /Removed \d+ items/.test(document.getElementById('remove-note').textContent), { timeout: 8000 }).catch(() => {});
  check('second click removes the rest', await page.evaluate(() => localStorage.getItem('cart') === null && !document.cookie.includes('mystery_cookie')));
  console.log('   after remove-all:', await panel.$eval('#remove-note', (e) => e.textContent));

  // ---- The banner ----
  const waitText = (needle, ms = 15000) =>
    panel.waitForFunction((n) => document.getElementById('banner').innerText.includes(n), { timeout: ms }, needle).then(() => true, () => false);
  check('finds the banner and names its maker', await waitText('A cookie banner is showing (made by cookieconsent2 legacy)'), await panel.$eval('#banner', (e) => e.innerText));
  const banner = () => panel.$eval('#banner', (e) => e.innerText);
  check('explains the consent framework before answering', (await banner()).includes('asks on behalf of 4 companies') && (await banner()).includes('Build an advertising profile of you'), await banner());
  check('decline button is offered', !(await panel.$eval('#decline', (e) => e.hidden)));
  check('nothing was clicked without the user', await page.evaluate(() => !document.cookie.includes('cc_cookie=')));

  await panel.click('#decline');
  check('declines and verifies', await waitText('Declined (made by cookieconsent2 legacy). We checked afterwards'), await banner());
  check('the page really recorded a refusal', await page.evaluate(() => decodeURIComponent(document.cookie).includes('"categories":["necessary"]')));
  check('framework answer is shown after declining', await waitText('Your current answer allows 0 of 11 purposes and 0 of 4 companies. 2 more are switched on under "legitimate interest"'), await banner());
  check('purposes show refused / on without asking', /Show basic adverts\s*on without asking/.test(await banner()) && /Build an advertising profile of you\s*refused/.test(await banner()), await banner());

  // ---- An answer already given ----
  check('says the banner was already answered, and how', await waitText('You have already answered this site’s cookie banner today. You allowed: making the site work. You refused: measuring visitors, advertising and tracking.'), await banner());
  check('nothing claimed before an answer existed', !t.includes('already answered'));

  // ---- The privacy policy ----
  // Chrome's real on-device model is not available in an automated test
  // browser, so the four AI interfaces are replaced by simple stand-ins.
  // Details are collapsed by default, so read all text, skipping parts that are hidden outright.
  const policyText = () => panel.$eval('#policy', (e) => { const c = e.cloneNode(true); c.querySelectorAll('[hidden]').forEach((n) => n.remove()); return [...c.querySelectorAll('h2,h3,p,li,span,a,blockquote,button')].filter((n) => !n.querySelector('h2,h3,p,li,span,a,blockquote,button')).map((n) => n.textContent.trim()).filter(Boolean).join('\n'); });
  check('finds the policy link', (await policyText()).includes(origin + '/privacy'), await policyText());
  const withoutAi = await policyText();
  console.log('   without on-device AI ->', withoutAi.includes('cannot run') ? 'says so plainly' : 'offers to explain');

  await panel.evaluate(() => {
    const ready = { availability: async () => 'available' };
    globalThis.Summarizer = { ...ready, create: async (o) => ({
      summarize: async (t) => (o.type === 'key-points' ? '- They collect your email and address.\n- They share your email with advertisers.' : 'In brief: ' + t.slice(0, 60)),
      destroy() {},
    }) };
    globalThis.LanguageModel = { ...ready, create: async () => {
      const session = {
        clone: async () => session,
        destroy() {},
        prompt: async (text) => { if (globalThis.__failPrompts) throw new DOMException('model crashed', 'UnknownError'); return text.includes('answer each question') ? JSON.stringify({ ads: 'yes', shared: 'yes', sold: 'not_stated', deletable: 'banana', retention: 'seven years' }) : JSON.stringify({ findings: [
          { topic: 'retention', answer: 'Order history is kept for seven years.', quote: 'We keep your order history for seven years.' },
          { topic: 'sold', answer: 'They sell your data to anyone.', quote: 'We sell all your personal data to anyone who pays.' },
        ] }); },
      };
      return session;
    } };
    globalThis.LanguageDetector = { ...ready, create: async () => ({ detect: async () => [{ detectedLanguage: 'en', confidence: 0.99 }] }) };
    globalThis.Translator = { ...ready, create: async ({ targetLanguage }) => ({ translate: async (t) => `[${targetLanguage}] ${t}` }) };
  });
  await panel.click('#recheck'); // a fresh look at the page, now with "AI" present
  await panel.waitForSelector('#explain:not([hidden])', { timeout: 10000 }).catch(() => {});
  check('offers to explain when on-device AI is present', !(await panel.$eval('#explain', (e) => e.hidden)), await policyText());
  check('says what the on-device AI can do', (await panel.$eval('#ai-status', (e) => e.textContent)).startsWith('On-device AI: summaries ready'));
  // Slow the stand-in model down a little so the working state can be seen.
  await panel.evaluate(() => { const make = Summarizer.create; Summarizer.create = async (o) => { await new Promise((r) => setTimeout(r, 700)); return make(o); }; });
  await panel.click('#explain');
  check('a spinner and the current step appear the moment it is clicked', await panel.evaluate(() => !document.getElementById('policy-working').hidden && document.getElementById('policy-progress').textContent.length > 0 && getComputedStyle(document.querySelector('.spinner')).animationName === 'spin'));
  await panel.waitForSelector('#policy-result:not([hidden])', { timeout: 15000 }).catch(() => {});
  await panel.waitForSelector('#policy-working[hidden]', { timeout: 15000 }).catch(() => {});
  check('the spinner goes away when it is done', await panel.$eval('#policy-working', (e) => e.hidden));
  let p = await policyText();
  check('shows the summary points', p.includes('They share your email with advertisers.'), p);
  const tileText = await panel.$$eval('#policy-tiles .tile', (els) => els.map((e) => `${e.className.replace('tile ', '')}:${e.querySelector('.answer').textContent}:${e.querySelector('.question').textContent}`));
  check('at-a-glance tiles show yes / no / not stated', tileText.join('|') === 'warn:Yes:Used for advertising|warn:Yes:Shared with other companies|muted:Not stated:Sold|muted:Not stated:You can ask to delete it', tileText.join('|'));
  check('a "kept for" banner and data-type chips are shown', (await panel.$eval('#policy-kept', (e) => e.textContent)) === 'Kept for: seven years' && (await panel.$$eval('.chip', (els) => els.map((e) => e.textContent).join())) === 'Email address,Home address,Pages you visit', await panel.$$eval('.chip', (els) => els.map((e) => e.textContent).join()));
  check('the long details are tucked away until asked for', !(await panel.$eval('#policy-more', (e) => e.open)));
  check('shows a finding with the policy’s own words', p.includes('How long they keep it') && p.includes('“We keep your order history for seven years.”'), p);
  check('drops a claim whose quote is not in the policy', !p.includes('sell your data to anyone'), p);
  check('lists the policy sections', ['What we collect', 'Sharing', 'Retention'].every((x) => p.includes(x)), p);
  await panel.$$eval('#policy-sections summary', (els) => els[1].click());
  await panel.waitForFunction(() => document.getElementById('policy').textContent.includes('In brief:'), { timeout: 8000 }).catch(() => {});
  check('explains one section on demand', (await policyText()).includes('In brief: We share your email address'), await policyText());

  // ---- Language ----
  await panel.select('#language', 'es');
  await sleep(1200);
  const es = await panel.evaluate(() => document.body.innerText);
  check('panel is translated on the device', es.includes('[es] What this site stores on your device') && es.includes('[es] They share your email with advertisers.'), es.slice(0, 400));
  // The quote sits in the collapsed details, so read its text directly.
  check('quotes stay in the policy’s own words', (await panel.$eval('#policy-findings', (e) => e.textContent)).includes('“We keep your order history for seven years.”'));
  check('the tiles are translated too', es.includes('[es] Used for advertising') && es.includes('[es] Yes'), es.slice(0, 600));
  check('cookie names are not translated', (await names()).includes('cc_cookie'));
  check('language choice is remembered', (await panel.evaluate(() => chrome.storage.local.get('language'))).language === 'es');
  await panel.select('#language', 'en');
  await sleep(600);
  check('switching back restores English', (await panel.evaluate(() => document.body.innerText)).includes('What this site stores on your device') && !(await panel.evaluate(() => document.body.innerText)).includes('[es]'));

  // ---- Taking the answer back ----
  await page.bringToFront();
  await panel.click('#ask-again');
  await sleep(2500);
  check('forgetting the answer brings the banner back', await page.evaluate(() => !document.cookie.includes('cc_cookie=') && document.documentElement.classList.contains('show--consent')));
  await panel.click('#recheck');
  check('panel sees the banner again after the reload', await waitText('A cookie banner is showing'), await banner());
  check('and no longer says it was answered', await panel.$eval('#answered-box', (e) => e.hidden));

  // A tab the icon was never clicked on is not readable.
  const other = await browser.newPage();
  await other.goto(origin + '/privacy', { waitUntil: 'load' });
  await other.bringToFront();
  await sleep(800);
  const otherState = await panel.evaluate(() => ({ noAccess: !document.getElementById('no-access').hidden, text: document.body.innerText }));
  console.log('   second tab without a click ->', otherState.noAccess ? 'no access (asks for a click)' : 'readable');

  // Optional: save pictures of the panel (SHOTS=/some/folder npm run test:e2e).
  if (process.env.SHOTS) {
    await page.bringToFront();
    await panel.setViewport({ width: 400, height: 900, deviceScaleFactor: 2 });
    await panel.$$eval('#stored-groups details', (els) => els[0] && (els[0].open = true));
    await sleep(300);
    await panel.screenshot({ path: path.join(process.env.SHOTS, 'panel.png'), fullPage: true });
  }

  // ---- Explaining the page itself (a licence shown without ordinary paragraphs) ----
  const licence = await browser.newPage();
  await licence.goto(origin + '/docs/LICENSE', { waitUntil: 'load' });
  await licence.bringToFront();
  await licence.triggerExtensionAction(extension);
  await panel.waitForFunction((u) => document.getElementById('policy-url').textContent === u, { timeout: 10000 }, origin + '/docs/LICENSE').catch(() => {});
  check('a licence page is recognised as the text to explain', !(await panel.$eval('#explain', (e) => e.hidden)), await policyText());
  await panel.click('#explain');
  await panel.waitForFunction(() => document.getElementById('policy-status').textContent.startsWith('Read and explained'), { timeout: 15000 }).catch(() => {});
  p = await policyText();
  check('its text is read even without paragraphs, and the result is shown', p.includes('They collect your email and address.') && !(await panel.$eval('#policy-result', (e) => e.hidden)), p);
  await licence.close();
  await page.bringToFront();
  await sleep(800);

  const links = await panel.$$eval('#report-bug, #request-feature', (els) => els.map((e) => e.href));
  check('bug and feature links go to the project’s issue forms, carrying only the version', /issues\/new\?template=bug_report\.yml&version=\d+\.\d+\.\d+$/.test(links[0]) && links[1].endsWith('issues/new?template=feature_request.yml'), links.join(' '));

  // ---- Known data breaches ----
  check('no breach card on a site with no known breach', await panel.$eval('#breach', (e) => e.hidden));
  const breached = await browser.newPage();
  await breached.goto(`http://adobe.com:${new URL(origin).port}/`, { waitUntil: 'load' });
  await breached.bringToFront();
  await breached.triggerExtensionAction(extension);
  await panel.waitForFunction(() => document.getElementById('site').textContent === 'adobe.com', { timeout: 10000 }).catch(() => {});
  const breachText = await panel.$eval('#breach', (e) => (e.hidden ? '(hidden)' : e.innerText));
  check('a breached site is flagged with date, size and what leaked', /adobe\.com ha(d|s had) .*known data breach/.test(breachText) && breachText.includes('October 2013') && breachText.includes('million accounts were affected') && breachText.includes('Leaked: ') && breachText.includes('Passwords'), breachText);
  check('the breach card credits its source and says nothing was looked up', breachText.includes('Have I Been Pwned') && breachText.includes('nothing was looked up online'), breachText);
  await breached.close();
  await page.bringToFront();
  await panel.waitForFunction(() => document.getElementById('site').textContent === 'localhost', { timeout: 10000 }).catch(() => {});
  check('the card goes away again on the other site', await panel.$eval('#breach', (e) => e.hidden));

  // ---- Failures say what went wrong ----
  await panel.evaluate(() => chrome.storage.local.get().then((all) => chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith('policy:')))));
  await panel.evaluate(() => { globalThis.__failPrompts = true; });
  const broken = await browser.newPage();
  await broken.goto(origin + '/privacy?broken=1', { waitUntil: 'load' });
  await broken.bringToFront();
  await broken.triggerExtensionAction(extension);
  await panel.waitForFunction((u) => document.getElementById('policy-url').textContent === u, { timeout: 10000 }, origin + '/privacy?broken=1').catch(() => {});
  await panel.waitForSelector('#explain:not([hidden])', { timeout: 10000 }).catch(() => {});
  await panel.click('#explain');
  await panel.waitForFunction(() => document.getElementById('policy').textContent.includes('Read and explained on your device.'), { timeout: 20000 }).catch(() => {});
  p = await policyText();
  check('a failed overview says so, and the summary still shows', p.includes('The quick overview could not be filled in (UnknownError: model crashed)') && p.includes('They share your email with advertisers.'), p);
  check('failed detailed answers say why', p.includes('The detailed answers could not be produced (UnknownError: model crashed).'), p);
  await panel.evaluate(() => { globalThis.__failPrompts = false; });
  await broken.close();
  await page.bringToFront();
  await sleep(800);

  // ---- The queue: ask for a second page while the first is still being read ----
  await panel.evaluate(() => chrome.storage.local.get().then((all) => chrome.storage.local.remove(Object.keys(all).filter((k) => k.startsWith('policy:')))));
  await panel.evaluate(() => {
    // Slow the stand-in down so the first text is still being read when the second is asked for.
    const make = LanguageDetector.create;
    LanguageDetector.create = async () => {
      const made = await make();
      const quick = made.detect;
      made.detect = async (t) => { await new Promise((r) => setTimeout(r, 2000)); return quick(t); };
      return made;
    };
  });
  const first = await browser.newPage();
  await first.goto(origin + '/privacy?again=1', { waitUntil: 'load' });
  await first.bringToFront();
  await first.triggerExtensionAction(extension);
  await panel.waitForSelector('#explain:not([hidden])', { timeout: 10000 }).catch(() => {});
  await panel.click('#explain');
  const second = await browser.newPage();
  await second.goto(origin + '/docs/LICENSE?again=1', { waitUntil: 'load' });
  await second.bringToFront();
  await second.triggerExtensionAction(extension);
  await panel.waitForFunction((u) => document.getElementById('policy-url').textContent === u, { timeout: 10000 }, origin + '/docs/LICENSE?again=1').catch(() => {});
  await panel.waitForSelector('#explain:not([hidden])', { timeout: 10000 }).catch(() => {});
  await panel.click('#explain');
  await sleep(300);
  p = await policyText();
  check('a second request waits in line instead of being ignored', p.includes('Waiting in line: 1 text ahead of this one'), p);
  check('the queue lists both texts', /privacy\s*working now/.test(p) && /LICENSE\s*waiting/.test(p), p);
  await panel.waitForFunction(() => document.getElementById('policy-queue').hidden && document.getElementById('policy-working').hidden, { timeout: 30000 }).catch(() => {});
  p = await policyText();
  check('both are finished in turn, and this page shows its own result', p.includes('Read and explained on your device.') && !(await panel.$eval('#policy-result', (e) => e.hidden)) && (await panel.$eval('#policy-queue', (e) => e.hidden)), p);
  check('both results were saved', await panel.evaluate(() => chrome.storage.local.get().then((all) => Object.keys(all).filter((k) => k.startsWith('policy:') && k.includes('again=1')).length === 2)));
  await first.bringToFront();
  await panel.waitForFunction((u) => document.getElementById('policy-url').textContent === u, { timeout: 10000 }, origin + '/privacy?again=1').catch(() => {});
  check('going back to the first page shows the first result', (await policyText()).includes('How long they keep it') || (await policyText()).includes('They collect your email'), await policyText());
  await first.close();
  await second.close();
  await page.bringToFront();
  await sleep(800);

  // ---- The tracking report ----
  // Chrome's permission prompt cannot be clicked by a test, so the prompt and
  // the browser-wide cookie list are replaced by stand-ins.
  const report = await browser.newPage();
  const reportErrors = [];
  report.on('pageerror', (e) => reportErrors.push(String(e)));
  await report.goto(`chrome-extension://${extensionId}/src/report/report.html`);
  await report.waitForSelector('#start');
  check('report asks before reading anything', await report.$eval('#report', (e) => e.hidden));
  await report.evaluate(() => {
    const soon = Date.now() / 1000 + 86400 * 200;
    const mk = (name, domain) => ({ name, domain, path: '/', secure: true, storeId: '0', expirationDate: soon });
    globalThis.__jar = [mk('_ga', '.shop.com'), mk('_ga', '.news.com'), mk('_fbp', '.shop.com'), mk('uid', '.doubleclick.net'), mk('SAPISID', '.google.com'), mk('lang', '.shop.com')];
    chrome.permissions.request = async () => true;
    chrome.cookies.getAll = async () => [...globalThis.__jar];
    chrome.cookies.remove = async ({ url, name }) => {
      const before = globalThis.__jar.length;
      globalThis.__jar = globalThis.__jar.filter((c) => !(c.name === name && url.includes(c.domain.replace(/^\./, ''))));
      return globalThis.__jar.length < before ? { name } : null;
    };
  });
  await report.click('#start');
  await report.waitForSelector('#report:not([hidden])', { timeout: 8000 }).catch(() => {});
  let r = await report.evaluate(() => document.body.innerText);
  check('report counts companies, sites and cookies', (await report.$eval('#stat-cookies', (e) => e.textContent)) === '4' && (await report.$eval('#stat-sites', (e) => e.textContent)) === '3', r);
  check('report names the companies', r.includes('Google') && r.includes('Facebook'), r);
  check('first check says so', r.includes('This is your first check'), r);
  await report.click('#remove-all');
  await report.waitForFunction(() => /Removed 4 tracking cookies/.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
  const jar = await report.evaluate(() => globalThis.__jar.map((c) => c.name));
  check('one click removes trackers but keeps sign-in and ordinary cookies', jar.join(',') === 'SAPISID,lang', jar.join(','));
  await report.evaluate(() => globalThis.__jar.push({ name: '_fbp', domain: '.shop.com', path: '/', secure: true, storeId: '0', expirationDate: Date.now() / 1000 + 999 }));
  await report.click('#refresh');
  await report.waitForFunction(() => /Since your last check/.test(document.body.innerText), { timeout: 8000 }).catch(() => {});
  r = await report.$eval('#compare', (e) => e.textContent);
  check('next check says who is still tracking', r === 'Since your last check earlier today: 1 still tracking you, 0 new, 2 gone.', r);
  check('no script errors in the report', reportErrors.length === 0, reportErrors.join(' | '));
  if (process.env.SHOTS) {
    await report.setViewport({ width: 1000, height: 800, deviceScaleFactor: 2 });
    await report.screenshot({ path: path.join(process.env.SHOTS, 'report.png'), fullPage: true });
  }
  await report.close();

  check('no script errors in the panel', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
