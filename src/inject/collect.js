// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs inside the page (isolated world) to list what the site has stored.
// It is passed to chrome.scripting.executeScript, so it must be one
// self-contained function: no imports, no outer variables.
export async function collectPageStorage(consentNames = []) {
  const out = { url: location.href, cookies: [], local: [], session: [], idb: [], consent: {} };
  // The site's record of your banner answer: the only cookie contents we read.
  try {
    for (const pair of document.cookie.split('; ')) {
      const at = pair.indexOf('=');
      if (at > 0 && consentNames.includes(pair.slice(0, at))) out.consent[pair.slice(0, at)] = pair.slice(at + 1);
    }
  } catch {}
  try {
    // cookieStore gives expiry dates; it exists on secure pages only.
    out.cookies = (await cookieStore.getAll()).map((c) => ({ name: c.name, domain: c.domain ?? location.hostname, expires: c.expires ?? null }));
  } catch {
    try {
      out.cookies = document.cookie.split('; ').filter(Boolean).map((pair) => ({ name: pair.split('=')[0], domain: location.hostname, expires: null }));
    } catch {}
  }
  try { out.local = Object.keys(localStorage); } catch {}
  try { out.session = Object.keys(sessionStorage); } catch {}
  try { out.idb = (await indexedDB.databases()).map((db) => db.name).filter(Boolean); } catch {}
  return out;
}

/**
 * Banners often sit inside a frame served from another address, which the
 * extension cannot reach with one-tab access. This lists those addresses so
 * the panel can ask the user for permission to reach them.
 */
export function listConsentFrames() {
  const hint = /consent|cookie|privacy|gdpr|cmp|sp_message|trustarc|onetrust|didomi|quantcast|usercentrics|sourcepoint/i;
  const origins = new Set();
  for (const frame of document.querySelectorAll('iframe[src]')) {
    let url;
    try {
      url = new URL(frame.src, location.href);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || url.origin === location.origin) continue;
    const box = frame.getBoundingClientRect();
    const large = box.width * box.height > innerWidth * innerHeight * 0.15;
    if (large || hint.test(`${frame.id} ${frame.title} ${frame.name} ${url.href}`)) origins.add(url.origin);
  }
  return [...origins].slice(0, 4);
}

/**
 * Delete the named cookies and storage entries from this page's site.
 * @param request  { cookies: [names], local: [names], session: [names], idb: [names] }
 */
export async function removeStored(request) {
  // A cookie is only deleted when the domain and path match how it was set,
  // which the page cannot see, so try every parent domain and path.
  const hosts = [];
  const labels = location.hostname.split('.');
  for (let i = 0; i < labels.length - 1; i++) hosts.push(labels.slice(i).join('.'));
  if (!hosts.length) hosts.push(location.hostname);
  const paths = ['/'];
  location.pathname.split('/').filter(Boolean).reduce((path, part) => (paths.push(`${path}/${part}`), `${path}/${part}`), '');

  for (const name of request.cookies ?? []) {
    for (const path of paths) {
      document.cookie = `${name}=; max-age=0; path=${path}`;
      for (const host of hosts) {
        document.cookie = `${name}=; max-age=0; path=${path}; domain=${host}`;
        document.cookie = `${name}=; max-age=0; path=${path}; domain=.${host}`;
      }
    }
  }
  for (const name of request.local ?? []) try { localStorage.removeItem(name); } catch {}
  for (const name of request.session ?? []) try { sessionStorage.removeItem(name); } catch {}
  for (const name of request.idb ?? []) try { indexedDB.deleteDatabase(name); } catch {}
  return true;
}
