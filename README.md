# Agreewise

A Chrome extension that explains what you are agreeing to when a site shows a cookie banner. Everything runs on your device; nothing is sent anywhere.

Click the toolbar icon on any site and a side panel shows:

1. **What the site stores on your device**: every cookie and storage entry, grouped by purpose (advertising, measuring, making the site work), with a plain description, who it belongs to and how long it is kept. It also shows what was added after you answered the banner.
2. **Remove**: one click removes tracking items; a second button removes everything the site stored.
3. **What the banner is asking**: on sites using the standard consent framework (IAB TCF), each purpose in plain words, and after you answer, which are allowed, refused, or switched on "without asking".
   If you already answered on an earlier visit, it says when and what you allowed or refused (OneTrust, Cookiebot, CookieYes, cookieconsent), and can forget the answer so the site asks again.
4. **Decline**: one click presses the banner's own reject path, using DuckDuckGo's open-source autoconsent rules, then checks the site recorded it.
5. **What the privacy policy says**: Chrome's built-in on-device AI summarises the policy and answers fixed questions (what is collected, who gets it, how long it is kept, your rights). Every answer must quote the policy; answers whose quote is not really in the policy are thrown away.
   Requests line up: you can ask for several pages, they are read one after another, and each result is kept for its page.
   **Known data breaches** of the site are flagged at the top, from a bundled copy of the Have I Been Pwned list (refreshed weekly by `.github/workflows/refresh-data.yml`, or by hand with `npm run build:data`). No lookup is sent.
6. **Your language**: the panel is translated on the device into any of the 39 languages Chrome's Translator supports.

7. **Who is tracking you** (opt-in): a report across your whole browser of which companies hold tracking cookies, on how many sites, kept until when, and who is still there since your last check. One click removes them all, or one company's, without signing you out.

## Where it runs

Any desktop Chrome 138+ on Windows, macOS, Linux and ChromeOS; the same zip works on all of them. Microsoft Edge and other Chromium browsers should run everything except, possibly, the on-device AI parts (untested). Firefox and Safari are not supported yet: they have no side panel API of this kind and no built-in AI, so they need a separate port.

## Limits, stated plainly

- The policy summary needs Chrome 138+ on a desktop computer able to run Chrome's on-device model (about 22 GB free disk, and 16 GB RAM or a 4 GB+ graphics card). Elsewhere everything except the summary still works.
- 39 languages, not every language.
- Declining works on banners autoconsent knows. Banners inside a frame from another address need one extra permission, which the panel asks for when needed. If a banner could only be hidden, the panel says so and does not call it declined.
- Cookies a site hides from page scripts (HttpOnly) are only visible and removable on sites you have given the extension permission for.
- An AI summary can be wrong. It is an aid, not legal advice.

## Permissions

The extension asks for no access to websites at install. Clicking its icon gives it temporary access to that one tab (`activeTab`). Access to all sites is requested only if you switch on "Decline automatically on every site".

## Build and test

```sh
npm install
npm run build        # bundles the autoconsent library into build/
npm test             # unit tests
npm run test:e2e     # loads the extension into Chrome against a local test site
```

Then open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and pick this folder.

Other scripts: `npm run build:data` refreshes the cookie database, `npm run icons` redraws the icons from `icons/logo.svg`, `npm run package` makes the store zip in `dist/`.

## How the code is laid out

| Path | What it does |
| --- | --- |
| `src/background.js` | Opens the panel; go-between for the banner-declining script |
| `src/panel/` | The side panel: page, styles, logic, translation |
| `src/lib/` | Pure logic with unit tests: cookie matching, grouping, banner and consent wording, policy finding and quote checking |
| `src/inject/` | Small functions run inside the page to read storage, the consent framework and the policy |
| `src/content/decline.js` | Wraps autoconsent; bundled to `build/decline.js` |
| `src/ai.js` | Every call to Chrome's on-device AI |
| `data/cookies.json` | Compiled Open Cookie Database |
| `test/` | Unit tests and the end-to-end test with its fixture site |

## Versions and releases

Agreewise uses three-part version numbers: `major.minor.patch`. Fixes raise the last number, new features the middle one, breaking changes the first. Every change that reaches users gets a new number, and [CHANGELOG.md](CHANGELOG.md) says what changed.

1. `npm run release -- patch "What changed"` (or `minor` / `major`). This updates `manifest.json`, `package.json` and `CHANGELOG.md` together; a test fails if they ever disagree.
2. Commit on a branch and open a pull request.
3. After merging, tag it: `git tag v1.2.3 && git push origin v1.2.3`. GitHub then builds the zip and publishes it as a release.
4. Upload that zip in the Chrome Web Store dashboard. Chrome updates installed copies by itself, usually within a few hours.

The installed version is shown in the extension. When Chrome has a newer version ready, an "Update to v…" button appears next to it.

## Licence

Copyright (C) 2026 Aakash Patel.

GPL-3.0-or-later. Third-party data and code are listed in [THIRD_PARTY.md](THIRD_PARTY.md).

Agreewise is and stays free. Anyone may share or change the code under the GPL, and every changed version must stay free and open too. The name "Agreewise" and its logo are not part of that licence: see [TRADEMARKS.md](TRADEMARKS.md).
