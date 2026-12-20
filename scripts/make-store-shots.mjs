// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Builds the 1280x800 Chrome Web Store screenshots from the pictures the
// end-to-end test saves:  SHOTS=<dir> npm run test:e2e && node scripts/make-store-shots.mjs <dir>
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/make-store-shots.mjs <folder with panel.png and report.png>');
const out = path.resolve('store/screenshots');
fs.mkdirSync(out, { recursive: true });
const data = (name) => `data:image/png;base64,${fs.readFileSync(path.join(dir, name)).toString('base64')}`;

// [file, headline, sub-line, picture, picture width in px, offset from the top of the picture in px]
const SHOTS = [
  ['1-stored.png', 'See what a site stores on your device', 'Grouped by purpose, with who it belongs to and how long it is kept. Remove trackers in one click.', 'panel.png', 400, 0],
  ['2-banner.png', 'Know what the cookie banner is really asking', 'Every purpose in plain words, and a button that declines for you and tells you honestly whether it worked.', 'panel.png', 400, 640],
  ['3-policy.png', 'The privacy policy, at a glance', 'Read on your own computer by Chrome’s built-in AI. Nothing is sent anywhere.', 'panel.png', 400, 1590],
  ['4-report.png', 'Who has been tracking you, and who still is', 'An optional report across all your sites, with one click to remove them.', 'report.png', 620, 0],
];

const page_ = (head, sub, img, width, top) => `<!doctype html><meta charset="utf-8"><style>
  body { margin: 0; width: 1280px; height: 800px; display: flex; font-family: -apple-system, "Segoe UI", Roboto, sans-serif; background: linear-gradient(135deg, #e6f5f1, #f7faf9); color: #12312b; overflow: hidden; }
  .text { flex: 1; padding: 0 56px 0 72px; display: flex; flex-direction: column; justify-content: center; }
  .brand { font-size: 26px; font-weight: 700; margin-bottom: 28px; } .brand span { color: #0f7f6f; }
  h1 { font-size: 50px; line-height: 1.12; margin: 0 0 20px; letter-spacing: -0.5px; }
  p { font-size: 23px; line-height: 1.45; margin: 0; color: #46605a; }
  .shot { width: ${width}px; max-height: 720px; align-self: center; margin: 0 64px 0 0; border-radius: 16px; overflow: hidden; box-shadow: 0 18px 50px rgba(18, 49, 43, 0.22); background: #fff; }
  .shot img { width: ${width}px; display: block; margin-top: -${top}px; }
</style><div class="text"><div class="brand">Agree<span>wise</span></div><h1>${head}</h1><p>${sub}</p></div><div class="shot"><img src="${img}"></div>`;

const browser = await puppeteer.launch();
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
for (const [file, head, sub, picture, width, top] of SHOTS) {
  await page.setContent(page_(head, sub, data(picture), width, top), { waitUntil: 'load' });
  await page.screenshot({ path: path.join(out, file) });
  console.log('wrote', path.join('store/screenshots', file));
}
await browser.close();
