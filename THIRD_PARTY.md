# Third-party material

## Open Cookie Database

`data/cookies.json` is compiled from the Open Cookie Database by Jack Kwakman and contributors, https://github.com/jkwakman/Open-Cookie-Database, licensed under the Apache License 2.0 (https://www.apache.org/licenses/LICENSE-2.0).

Changes made: `scripts/build-cookie-db.mjs` keeps the name, category, data controller, description and retention columns, merges the "Necessary" category into "Functional", and reshapes the rows into a lookup table.

## autoconsent

`build/decline.js`, `build/autoconsent-bg.js` and `build/rules.json` are built from `@duckduckgo/autoconsent` by Duck Duck Go, Inc., https://github.com/duckduckgo/autoconsent, licensed under the Mozilla Public License 2.0 (https://www.mozilla.org/MPL/2.0/). The library is used unmodified; its source is available at that address.

## Consent framework purposes

The purpose numbers in `src/lib/purposes.js` follow the IAB Europe Transparency and Consent Framework. The labels and explanations are our own wording, not IAB Europe's text.

## Have I Been Pwned breach list

`data/breaches.json` is compiled from the public breach list of Have I Been Pwned, https://haveibeenpwned.com/, licensed under the Creative Commons Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/). It was shortened to the site, date, number of accounts and kinds of data for each breach. The extension shows the source wherever this data appears.
