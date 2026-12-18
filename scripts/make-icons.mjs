// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Renders icons/logo.svg to the PNG sizes Chrome needs. Run with: npm run icons
import puppeteer from 'puppeteer';
import { readFile, writeFile } from 'node:fs/promises';

const dir = new URL('../icons/', import.meta.url);
const svg = await readFile(new URL('logo.svg', dir), 'utf8');
const browser = await puppeteer.launch({ headless: true });
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await writeFile(new URL(`icon${size}.png`, dir), await page.screenshot({ omitBackground: true }));
}
await browser.close();
console.log('icons written');
