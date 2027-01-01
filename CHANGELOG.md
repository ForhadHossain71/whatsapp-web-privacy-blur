# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.1.1] - 2027-01-01

### Added
- Resume now, while masking is paused.
- A "partly checked" state for screens with more items than one check covers.
- Live check for Media, Avatars and Typing when only those are chosen.
- A question before all settings are reset.
- A button to the right browser page when site access is missing.
- Name, description and shortcut names in Bangla.
- Tests on every push and before each release.

### Changed
- Masked text can no longer be selected or copied. The message box and search box still can.
- A page that is no longer recognised is now covered in Custom mode too, not only in Everything.
- Alt is only used when holding it is your way to peek. In the hover modes it is left to the browser.
- Chips say "Chosen" instead of "On" while masking is off or paused.
- The extension's home page is now the GitHub project.
- `mask.css` is about 15% smaller.

### Fixed
- Tabs that were already open could be readable for a moment at install or update.
- The live check trusted its own marker. It now needs a real effect that hides the item.
- The popup claimed to have checked every item when it had stopped early.
- Items you were peeking at counted as leaks.
- Saving in the popup, settings page and shortcuts at the same time could lose a change.
- A slow first read could replace a newer setting.
- An app page that changed into an unknown one was still trusted. A password box in a dialog was no reason to, and the real lock screen now always wins.
- With a delayed peek, the browser tooltip could show a full name over a masked one.
- Everything could be clicked during Presentation Mode and changed the saved choice.
- Removing the extension left its marks and the hidden tab title in open tabs.
- Updates piled up copies of the style sheet in open tabs.
- Old synced settings from 2.0.0 stayed behind and could come back.
- The texts promised that Alt always works in Presentation Mode, even with Never.
- The "Locked chats" button was masked although it names no one.
- The description was too long for the Chrome Web Store.
- The release ZIP lacked the README and privacy policy.

## [2.1.0] - 2026-12-25

### Added
- Live check: the popup and icon show whether visible items are really masked.
- Presentation Mode with solid masks. Hold Alt to peek.
- Cover now, and a 10-minute pause.
- Separate choices for previews, avatars and typing.
- Peek modes, blur strength, hidden tab title, and masking when idle or away.
- Shortcuts: Alt+X, Alt+P and Alt+C.
- Bangla interface and system theme.
- App lock page: masked nickname and an animated profile picture.
- Light popup animations, and winter snow that follows the seasons of your region.
- Automated tests.

### Changed
- New CSS-based engine. New messages are masked in the same frame they appear.
- Masking is on after install.
- Settings stay on this computer instead of syncing. Choices from 2.0.0 carry over.
- Added the `scripting` permission, to protect tabs that are already open.

### Fixed
- Content could be readable while the page loaded, or while messages kept arriving.
- Outdated WhatsApp selectors.
- WhatsApp's app lock page stayed blurred, so the password box could not be read.
- Unknown text already on the page, such as the message box hint, was not masked.
- The popup said "You're protected" without checking the page.
- "Disable Blur" left single categories blurred.
- Locked switches could still be changed with the keyboard. Low text contrast.

## [2.0.0] - 2026-11-06

### Added
- Brand-new white interface with an optional dark theme.
- Settings inside the toolbar popup, so no new tab is needed.
- Status shield showing **off**, **partially protected** and **protected** states.
- Quick tiles to toggle Names, Messages and Media from the main popup.
- Extension icons in 16, 32, 48 and 128 px.
- Telegram credit link.

### Changed
- Settings now apply instantly through `chrome.storage.onChanged` instead of reloading WhatsApp Web.
- Blur re-application is debounced for smoother performance on busy chats.
- Removed the unused `scripting` permission.

### Fixed
- Media blur was not removed after turning the media option off.
- Settings icon showed garbled characters because of a missing UTF-8 charset.

## [1.0.0]

### Added
- First release: blur names, messages and media on WhatsApp Web with hover to reveal.

[Unreleased]: https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/compare/v2.1.1...HEAD
[2.1.1]: https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/releases/tag/v2.1.1
[2.1.0]: https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/releases/tag/v2.1.0
[2.0.0]: https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/releases/tag/v2.0.0
