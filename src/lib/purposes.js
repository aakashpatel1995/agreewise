// Copyright (C) 2026 Aakash Patel. Part of Agreewise.
// SPDX-License-Identifier: GPL-3.0-or-later

// Plain-language explanations of the standard purposes that consent banners
// built on the IAB "Transparency and Consent Framework" ask about.
// The numbering is the framework's; the wording is our own.

export const PURPOSES = {
  1: { label: 'Store things on your device', explain: 'Save cookies or similar files in your browser and read them back later.' },
  2: { label: 'Show basic adverts', explain: 'Pick adverts using simple facts like the page you are on or your rough location, without a profile of you.' },
  3: { label: 'Build an advertising profile of you', explain: 'Record what you do over time to build a picture of your interests for advertising.' },
  4: { label: 'Show adverts based on your profile', explain: 'Use that picture of your interests to choose which adverts you see.' },
  5: { label: 'Build a profile to personalise content', explain: 'Record what you read or watch to build a picture of your interests for recommendations.' },
  6: { label: 'Show content based on your profile', explain: 'Use that picture of your interests to choose which articles or videos you are shown.' },
  7: { label: 'Measure how adverts perform', explain: 'Check whether you saw or clicked an advert.' },
  8: { label: 'Measure how content performs', explain: 'Check which pages you viewed and for how long.' },
  9: { label: 'Audience research', explain: 'Combine your activity with other data to produce statistics about the kinds of people who visit.' },
  10: { label: 'Improve their products', explain: 'Use your activity to build or improve the companies’ own systems.' },
  11: { label: 'Show basic content', explain: 'Pick which content to show using simple facts like the page you are on, without a profile of you.' },
};

export const SPECIAL_FEATURES = {
  1: { label: 'Use your precise location', explain: 'Use GPS-level location, accurate to within a few hundred metres.' },
  2: { label: 'Fingerprint your device', explain: 'Read technical details of your device, such as fonts or screen size, to recognise it without cookies.' },
};
