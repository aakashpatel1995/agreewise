# Chrome Web Store listing (paste-ready)

**Name:** Agreewise

**Summary (132 max):**
Explains what a site stores, what its cookie banner is asking, and what its privacy policy says. On your device, in your language.

**Category:** Privacy & Security

**Description:**

Every site asks you to accept cookies. Almost none explain what that means. Agreewise does, in plain words and in your own language, without sending anything off your computer.

Click the icon on any site to see:

• Whether the site has had a known data breach: when, how many accounts, and what leaked (checked on your device; source: Have I Been Pwned)
• What the site has stored on your device, grouped by purpose, with who it belongs to and how long it is kept
• What was added after you answered the banner
• One-click removal of tracking items, or of everything the site stored
• An optional report of every company tracking you across your browser, who is still there since last time, and one click to remove them
• What the cookie banner is really asking for, purpose by purpose
• A button that declines non-essential cookies for you, and tells you honestly whether it worked
• The privacy policy at a glance: is your data used for advertising, shared, sold, can you delete it, and how long it is kept
• A plain summary of the policy, with the policy's own words quoted in the details
• Works on terms, licences and other legal pages too; ask for several pages and they are read in turn

Private by design
• No account, no server, no analytics
• Asks for no access to websites when installed; it looks at a tab only when you click its icon
• Summaries and translations are made by Chrome's built-in on-device AI

Good to know
• Policy summaries need a recent desktop Chrome on a computer able to run Chrome's on-device model. Everything else works everywhere.
• The panel can be shown in 39 languages.
• Declining works on the banner products the open-source autoconsent rules know.
• Summaries are written by an AI model and can be wrong. This is not legal advice.

Free and open source (GPL-3.0).

## Single purpose

Explain to the user what a website stores and asks consent for, and let them decline or remove it.

## Permission justifications

- **activeTab**: read the current tab's cookies, storage names, consent banner and privacy policy when the user clicks the toolbar icon.
- **scripting**: run the small reader functions and the banner-declining script in that tab.
- **cookies**: list and, at the user's request, remove cookies including those hidden from page scripts.
- **sidePanel**: show the explanation beside the page.
- **storage**: keep the language choice, cached translations and cached explanations on the device.
- **Optional host access (all sites)**: requested only if the user turns on "Decline automatically on every site" or opens the tracking report, or, for single addresses, when a banner sits in a frame from another address.

## Data usage form

Nothing is transmitted off the device, so tick no data types. Certify all three: not sold, not used for unrelated purposes, not used for creditworthiness.

The store's rules (in force since 1 August 2026) still want local handling disclosed, which the description and privacy policy do: Agreewise reads cookie names, storage names, the banner and the policy text of the tab you click on, on your device only.

**Privacy policy URL:** https://github.com/aakashpatel1995/agreewise/blob/main/PRIVACY.md

## Screenshots (1280x800)

In `store/screenshots/`: `1-stored.png`, `2-banner.png`, `3-policy.png`, `4-report.png`. Rebuild with `SHOTS=<folder> npm run test:e2e && node scripts/make-store-shots.mjs <folder>`. They show the test site, not a real one.

**Store icon:** `icons/icon128.png`. **Upload:** `dist/agreewise-<version>.zip`.

## Note for the reviewer

To test: open any site with a cookie banner and click the toolbar icon; the side panel opens. Policy summaries need Chrome's built-in on-device model (desktop, see chrome://on-device-internals); without it the rest still works. No account or sign-in exists.

## Remote code

None. Chrome's built-in AI models are not remote code.
