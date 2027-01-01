# Privacy Policy

_Last updated: 1 January 2027_

WA Privacy Pro ("the extension") is built to protect your privacy, not to collect data.

## What the extension does

The extension masks names, messages, media and typed text on `https://web.whatsapp.com`. To do that it processes page elements, and it counts how many visible items are masked. All of this happens locally inside your browser. Page content is never stored.

This is a visual aid. Masked text stays in the page, so screen readers and find in page can still reach it. Screenshots show what is on screen, and system notifications are not masked.

## Data we collect

**None.** The extension does not collect, record, sell, or share any personal information, browsing activity, messages, contacts, or media.

## Data stored on your device

The extension saves only your preferences:

| Item | Where it is stored | Purpose |
|---|---|---|
| Settings, such as what to mask, blur strength, theme and language | `chrome.storage.local` | Remember your choices on this computer. |
| A copy of the theme | Extension `localStorage` | Show the right theme without a flash. |

These values stay on your computer and are removed with the extension. When updating from 2.0.0, your old choices (`allBlur`, `blurNames`, `blurMessages`, `blurMedia`) are read from Chrome's synced storage, saved on this computer, and then deleted from synced storage. If Chrome cannot delete them, the extension tries again at its next update.

## Network requests

The extension makes **no network requests** and loads no remote code, analytics, or trackers.

## Permissions

- `storage`: to save the preferences listed above.
- `scripting`: to protect WhatsApp Web tabs that were already open at install or update.
- Host access to `https://web.whatsapp.com/*`: to mask content on WhatsApp Web only.

## Third parties

No data is shared with any third party.

## Changes

If this policy changes, the update will be published in this file with a new date.

## Contact

Questions? Message [@forhad71 on Telegram](https://t.me/forhad71) or [open an issue](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/issues).
