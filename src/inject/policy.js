// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Run inside the page via chrome.scripting.executeScript. Each must be one
// self-contained function: no imports, no outer variables.

/** Every link on the page, for the policy finder. */
export function listLinks() {
  return {
    url: location.href,
    title: document.title,
    links: [...document.querySelectorAll('a[href]')].slice(0, 3000).map((a) => ({ href: a.getAttribute('href'), text: (a.textContent || a.getAttribute('aria-label') || '').trim().slice(0, 120) })),
  };
}

/**
 * Read a policy's text. `url` must be this page or on the same site, so the
 * page is allowed to fetch it and the extension needs no extra permission.
 */
export async function extractPolicy(url) {
  let doc = document;
  if (url && url.split('#')[0] !== location.href.split('#')[0]) {
    let response;
    try {
      // credentials: 'omit' asks for the public version, without your cookies.
      response = await fetch(url, { credentials: 'omit' });
    } catch {
      return { error: 'fetch-failed' };
    }
    if (!response.ok) return { error: 'fetch-failed' };
    doc = new DOMParser().parseFromString(await response.text(), 'text/html');
  }
  const root = (doc.querySelector('main, article, [role="main"]') ?? doc.body).cloneNode(true);
  root.querySelectorAll('script, style, noscript, nav, header, footer, aside, form, svg, iframe, button').forEach((node) => node.remove());
  const selector = 'h1, h2, h3, h4, p, li, td, dd';
  const blocks = [];
  let total = 0;
  for (const node of root.querySelectorAll(selector)) {
    if (node.querySelector(selector)) continue; // its children will be listed instead
    const text = node.textContent.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    blocks.push({ tag: node.tagName.toLowerCase(), text });
    total += text.length;
    if (total > 250_000) break; // far longer than any real policy we need to read
  }
  return { url: url || location.href, title: doc.title, lang: doc.documentElement.lang || '', blocks };
}
