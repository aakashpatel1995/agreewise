# Changelog

What changed in each version. Newest first.

## 0.4.1 (2026-12-28)

- Refreshed the list of known data breaches and the cookie database.

## 0.4.0 (2026-12-20)

- New: a warning when the site you are on has had a known data breach, with the date, number of accounts and kinds of data leaked. The list (from Have I Been Pwned, CC BY 4.0) is bundled and checked on your device; no lookup is sent.
- The breach list and cookie database are refreshed by a weekly job that proposes a new version.

## 0.3.2 (2026-12-20)

- New logo: a cookie with a bite taken out and a tick on it.

## 0.3.1 (2026-12-19)

- New: "Report a bug" and "Suggest a feature" links in the panel and the tracking report. They open the project's public GitHub forms; nothing is sent automatically.
- Every failure in the policy explainer now says what went wrong: page could not be fetched (with the site's error number), page had no readable text, overview or detailed answers failed (with the reason), or parts were skipped.
- Refusing access for a banner in a frame now shows a message instead of doing nothing.
- Store listing kit: screenshots and updated listing text.

## 0.3.0 (2026-12-18)

- New: an at-a-glance overview of a policy. Four yes/no tiles (advertising, sharing, selling, deletion), a "Kept for" banner and chips for the kinds of data the policy mentions.
- The long quotes and section list are now folded under "Show the details".

## 0.2.3 (2026-12-18)

- New: a queue. Ask for several pages to be explained and each is read in turn; the result is kept for its page.
- Pages left open while the extension is reloaded or updated no longer log an "Extension context invalidated" error.
- After an update, the banner finder starts again in tabs that were already open, without needing a refresh.

## 0.2.2 (2026-12-18)

- Clicking "Explain this policy" now shows a spinner, the current step and a timer straight away.
- The on-device model is started the instant you click, which Chrome requires before it will download it.
- If the model does not answer, the panel says which step it stopped at instead of waiting for ever.
- A status line shows what the on-device AI can do on this computer.

## 0.2.1 (2026-12-18)

- The policy explainer now shows its summary as soon as it is ready and adds the detailed answers as they arrive, instead of sometimes showing nothing at the end.
- New: "Explain the page I am on" explains any page, such as terms or a licence, including pages not built from ordinary paragraphs.
- If the on-device AI fails, the panel now says which error it was.

## 0.2.0 (2026-12-18)

- Explains a banner answer you gave on an earlier visit, and can forget it so the site asks again.
- The panel and report show the installed version, and an "Update" button when a newer one is ready.
- Releases now follow a fixed procedure (see README).

## 0.1.0 (2026-12-18)

- First version: what a site stores and for how long, one-click remove, banner explanation and decline, on-device policy summary, 39 languages, opt-in tracking report.
