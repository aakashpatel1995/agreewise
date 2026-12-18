// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// A tiny local website for the end-to-end tests: it sets known cookies and
// storage, and links to a privacy policy.
import http from 'node:http';

const PAGES = {
  '/': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fixture shop</title></head><body>
    <h1>Fixture shop</h1>
    <p>A page that stores a few things.</p>
    <a href="/privacy">Privacy policy</a>
    <button id="accept">Accept all</button>
    <!-- A banner with the markup of the open-source "cookieconsent" v2 library. -->
    <div id="cc_div"><div id="cm">
      <p>We use cookies to personalise adverts.</p>
      <div id="cm_btns">
        <button id="cm_primary_btn">Accept all</button>
        <button id="cm_secondary_btn">Reject all</button>
      </div>
    </div></div>
    <script>
      // The banner, plus a minimal version of the standard consent API (IAB TCF).
      const tcf = { eventStatus: 'cmpuishown', consents: {}, li: {} };
      const listeners = [];
      const tcData = (listenerId) => ({
        eventStatus: tcf.eventStatus, gdprApplies: true, listenerId,
        purpose: { consents: tcf.consents, legitimateInterests: tcf.li },
        specialFeatureOptins: {}, vendor: { consents: tcf.consents.vendors ?? {} },
      });
      window.__tcfapi = (command, version, callback, parameter) => {
        if (command === 'ping') callback({ cmpLoaded: true }, true);
        else if (command === 'addEventListener') { listeners.push(callback); callback(tcData(listeners.length), true); }
        else if (command === 'removeEventListener') { listeners[parameter - 1] = null; callback(true); }
        else if (command === 'getVendorList') callback({ vendors: { 1: {}, 2: {}, 3: {}, 4: {} } }, true);
        else callback(null, false);
      };
      const answer = (accepted) => {
        document.documentElement.classList.remove('show--consent');
        document.getElementById('cc_div').style.display = 'none';
        document.cookie = 'cc_cookie=' + encodeURIComponent(JSON.stringify({ categories: accepted ? ['necessary', 'analytics', 'marketing'] : ['necessary'], consentTimestamp: new Date().toISOString() })) + '; max-age=15552000; path=/';
        tcf.eventStatus = 'useractioncomplete';
        tcf.consents = accepted ? { 1: true, 2: true, 3: true, 4: true } : { 1: false };
        tcf.li = { 2: true, 7: true };
        listeners.forEach((cb, i) => cb && cb(tcData(i + 1), true));
      };
      if (!document.cookie.includes('cc_cookie=')) document.documentElement.classList.add('show--consent');
      else document.getElementById('cc_div').style.display = 'none';
      document.getElementById('cm_primary_btn').addEventListener('click', () => answer(true));
      document.getElementById('cm_secondary_btn').addEventListener('click', () => answer(false));
    </script>
    <script>
      localStorage.setItem('cart', '[]');
      sessionStorage.setItem('_hjSessionUser_123', 'x');
      // "Accepting" drops marketing cookies, as real banners do.
      document.getElementById('accept').addEventListener('click', () => {
        document.cookie = '_fbp=fb.1.123; max-age=7776000; path=/';
        document.cookie = '_gcl_au=1.1.99; max-age=7776000; path=/';
      });
    </script></body></html>`,
  '/privacy': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Privacy policy</title></head><body>
    <h1>Privacy policy</h1>
    <h2>What we collect</h2><p>We collect your email address, your delivery address and the pages you visit.</p>
    <h2>Sharing</h2><p>We share your email address with advertising partners so they can show you adverts on other websites.</p>
    <h2>Retention</h2><p>We keep your order history for seven years.</p>
    </body></html>`,
};

PAGES['/docs/LICENSE'] = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>LICENSE</title></head><body>
  <main><textarea readonly style="width:90%;height:300px">Everyone is permitted to copy and distribute verbatim copies of this license document.

You may convey verbatim copies of the Program's source code as you receive it, in any medium.

There is no warranty for the program, to the extent permitted by applicable law.</textarea>
  <div style="white-space:pre-wrap">Everyone is permitted to copy and distribute verbatim copies of this license document.

You may convey verbatim copies of the Program's source code as you receive it, in any medium.

There is no warranty for the program, to the extent permitted by applicable law.</div></main></body></html>`;

export function startServer() {
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    const body = PAGES[path];
    if (!body) {
      res.writeHead(404).end('not found');
      return;
    }
    const headers = { 'content-type': 'text/html; charset=utf-8' };
    if (path === '/') {
      headers['set-cookie'] = [
        '_ga=GA1.1.111.222; Max-Age=63072000; Path=/',
        'sessionid=abc123; HttpOnly; Path=/',
        'mystery_cookie=1; Max-Age=86400; Path=/',
      ];
    }
    res.writeHead(200, headers).end(body);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, origin: `http://localhost:${server.address().port}` })));
}
