<div align="center">

<img src="icons/icon128.png" alt="WA Privacy Pro logo" width="96" height="96">

# WA Privacy Pro

**Mask names, messages, photos and videos on WhatsApp Web, with a live check that it is really on.**

A lightweight, privacy-first Chrome extension that hides your chats from people nearby<br>
and from anyone watching your shared screen.

[![Manifest V3](https://img.shields.io/badge/Manifest-V3-4f46e5?style=for-the-badge&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![Release](https://img.shields.io/github/v/release/ForhadHossain71/whatsapp-web-privacy-blur?style=for-the-badge&color=7c3aed&label=Release)](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-16a34a?style=for-the-badge)](LICENSE)
[![Telegram](https://img.shields.io/badge/Telegram-@forhad71-229ED9?style=for-the-badge&logo=telegram&logoColor=white)](https://t.me/forhad71)

[**Download**](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/releases/latest) ·
[Install guide](#-installation) ·
[Report a bug](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/issues/new?template=bug_report.yml) ·
[Request a feature](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/issues/new?template=feature_request.yml)

<br>

<img src="docs/screenshots/banner.png" alt="WA Privacy Pro popup in light mode, and in dark mode with Bangla text" width="100%">

</div>

---

## 📑 Table of contents

- [Features](#-features)
- [Screenshots](#-screenshots)
- [Installation](#-installation)
- [How to use](#-how-to-use)
- [How it works](#-how-it-works)
- [Privacy and permissions](#-privacy-and-permissions)
- [Browser support](#-browser-support)
- [Project structure](#-project-structure)
- [Development](#-development)
- [Troubleshooting](#-troubleshooting)
- [Roadmap](#-roadmap)
- [Contributing](#-contributing)
- [License](#-license)
- [Author](#-author)

## ✨ Features

| | Feature | Description |
|---|---|---|
| 🔎 | **Live check** | The popup and icon show whether visible items are really hidden, not just that a switch is on. |
| 🔒 | **On from the start** | Masking is on after install, and pages stay hidden while they load. |
| 🖥️ | **Presentation Mode** | Solid masks for screen sharing. Hover shows nothing. Hold <kbd>Alt</kbd> to peek, unless peeking is set to **Never**. |
| 🙈 | **Cover now** | Hides the whole page in one click. |
| 🎚️ | **Fine-grained control** | Names, previews, messages, media, avatars and typing, each on its own. |
| 👀 | **Peek your way** | On hover, after a short hover, with <kbd>Alt</kbd>, or never. |
| ⏱️ | **Automatic** | Mask when idle or when you leave the window, even if the main switch is off. Pause for 10 minutes, or resume at once. |
| ⌨️ | **Shortcuts** | <kbd>Alt</kbd>+<kbd>X</kbd> masking, <kbd>Alt</kbd>+<kbd>P</kbd> Presentation Mode, <kbd>Alt</kbd>+<kbd>C</kbd> cover. |
| 🔐 | **Playful lock screen** | On WhatsApp's app lock page, your nickname is masked and your picture plays a small animation. The password box is never touched. |
| ❄️ | **Winter snow** | Light snow in the popup and settings during winter in your region. Can be turned off. |
| 🌗 | **Themes and languages** | System, light and dark. English and Bangla. |
| 🛡️ | **Privacy-first** | Plain JavaScript. No trackers, no network requests. Settings stay on your computer. |

## 📸 Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/popup-active.png" width="240" alt="Popup showing that masking is active"><br><sub><b>Live check</b></sub></td>
    <td align="center"><img src="docs/screenshots/popup-custom-bangla.png" width="240" alt="Popup in dark mode, in Bangla, with custom choices"><br><sub><b>Custom, dark, Bangla</b></sub></td>
    <td align="center"><img src="docs/screenshots/settings.png" width="240" alt="Settings page"><br><sub><b>Settings</b></sub></td>
  </tr>
</table>

## 🚀 Installation

### Option 1: Download the release (recommended)

1. Go to the [**latest release**](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/releases/latest) and download `wa-privacy-pro-vX.Y.Z.zip`.
2. Unzip it to a folder you will keep (for example `Documents/wa-privacy-pro`).
3. Open `chrome://extensions` in your browser.
4. Turn on **Developer mode** (top-right corner).
5. Click **Load unpacked** and select the unzipped folder.
6. Pin **WA Privacy Pro** from the puzzle-piece menu so it is always one click away.

### Option 2: Clone from source

```bash
git clone https://github.com/ForhadHossain71/whatsapp-web-privacy-blur.git
```

Then follow steps 3 to 6 above and select the cloned `whatsapp-web-privacy-blur` folder.

> [!TIP]
> Using **Microsoft Edge**, **Brave** or **Opera**? Open `edge://extensions`, `brave://extensions` or `opera://extensions` instead. The steps are the same.

### Updating

Download the new release (or run `git pull`), then click the **↻ reload** icon on the extension card in `chrome://extensions`. Open WhatsApp Web tabs are protected again by themselves.

## 🧑‍💻 How to use

1. Open [web.whatsapp.com](https://web.whatsapp.com) and sign in as usual. Masking is already on.
2. Click the **WA Privacy Pro** icon to see whether it is working in this tab.
3. Choose **Everything**, or **Custom** to pick single items.
4. Before sharing your screen, turn on **Presentation Mode**.

| Icon | Meaning |
|---|---|
| **ON** | Every visible item in the check is masked. |
| **PRE** | The same, in Presentation Mode. |
| **!** | Something visible is not masked, the page was not recognised, or there is more on screen than one check covers. The popup says which. |
| **●** | The page is covered. |
| **II** | Paused. |
| **OFF** | Nothing is masked. |

> [!IMPORTANT]
> This is a visual aid. It does not encrypt chats, lock your account, hide system notifications or block screenshots. See [Limits](#limits).

### Good to know

- **Peeking is not a leak.** An item you hold open by hovering, or with <kbd>Alt</kbd>, is left out of the live check.
- **Cover and Presentation Mode stay on after a browser restart**, until you turn them off. That is the safer choice for shared screens. The popup reminds you before WhatsApp Web is open. To uncover, use your cover shortcut, or click the extension icon and choose **Uncover**.
- **A pause ends at its set time**, also if the browser was closed in between.
- **Automatic masking works even if the main switch is off.** "Mask when I leave the window" and "Mask when idle" are separate choices, and both are off by default. Only a pause holds them back.
- **Unrecognised pages stay covered** in every mode until you turn masking off.

### Limits

- Normal blur hides content from eyes, not from software. Masked text cannot be selected or copied with the mouse or <kbd>Ctrl</kbd>+<kbd>A</kbd>, but the text is still in the page: **screen readers** can read it, and **find in page** can find it.
- **Screenshots and recordings** capture what is on screen. Blurred shapes, and anything you peek at, are included.
- **System notifications** from WhatsApp are outside the page and are not masked.
- For screen sharing, use **Presentation Mode** or **Cover**. They are the strong modes.

## ⚙️ How it works

```mermaid
flowchart LR
    A["Popup and settings"] --> B[("chrome.storage.local")]
    B --> C["Content script"]
    C -- "sets flags on the page root" --> D["mask.css hides matching items"]
    D -- "live check, counts only" --> C
    C -- "status" --> A
```

- All masking is done by **CSS**, so a new message is masked in the same frame it appears.
- `content/selectors.js` is the only file that knows WhatsApp's page structure. `content/mask.css` is generated from it.
- If part of a row, list or chat is not recognised, the **whole** row, list or text is masked instead.

## 🔐 Privacy and permissions

WA Privacy Pro does **not** collect or transmit any data, and it makes **no network requests**. Page content is processed only in your browser, to mask it.

| Permission | Why it is needed |
|---|---|
| `storage` | Saves your settings on this computer. |
| `scripting` | Protects WhatsApp Web tabs that were already open when the extension was installed or updated. |
| `https://web.whatsapp.com/*` | Lets the extension work on WhatsApp Web, and only there. |

Read the full [Privacy Policy](PRIVACY.md).

## 🌐 Browser support

| Browser | Status |
|---|---|
| Google Chrome | ✅ Tested: the full test suite passes on Chrome 159, Windows 10 |
| Microsoft Edge | ✅ Tested: all browser tests pass on Edge 159, Windows 10 |
| Brave, Opera, other Chromium browsers | Expected to work because they use the same engine. **Not tested.** |
| Firefox | ❌ Not yet (see [Roadmap](#-roadmap)) |

Version 111 or later is required.

## 📁 Project structure

```text
whatsapp-web-privacy-blur/
├── manifest.json          # Extension manifest (MV3)
├── _locales/              # Name and description in English and Bangla
├── background.js          # Shortcuts, icon badge, already open tabs
├── content/
│   ├── selectors.js       # What to mask on WhatsApp Web
│   ├── mask.css           # Generated from selectors.js
│   └── content.js         # Page flags, live check, idle and peek
├── shared/                # Settings, texts, theme and UI helpers
├── popup.html / .js       # Toolbar popup
├── options.html / .js     # Settings page
├── ui.css                 # Shared design system
├── tools/build.mjs        # Generates mask.css
└── tests/                 # Automated tests on a made-up page
```

## 🧪 Development

Needs Node 22+ and Chrome or another Chromium browser. There are no packages to install.

```bash
node tools/build.mjs    # after editing content/selectors.js
node tests/run.mjs      # all tests, about two minutes
```

The tests look for Chrome, then Chromium, Edge and Brave in their usual places. Set `CHROME_PATH` to choose one. GitHub runs every group except `speed` on each push and pull request, and again before a release.

The tests load the extension in real Chrome on a made-up chat page. They cannot prove that every part of a signed-in account is masked, so check that by hand before a release.

## 🩺 Troubleshooting

<details>
<summary><b>The popup says "Reload needed"</b></summary>

Click **Reload tab** in the popup. This can happen when Chrome had put the tab to sleep.
</details>

<details>
<summary><b>The popup says "No site access"</b></summary>

Click **Open extension page**. Under **Site access**, allow `https://web.whatsapp.com`, then reload the WhatsApp tab.
</details>

<details>
<summary><b>The icon shows "!" or something is still readable</b></summary>

WhatsApp Web changes its page from time to time. Use **Cover now** if you need to hide it at once, then [open a bug report](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/issues/new?template=bug_report.yml). Please do not include real names or messages.
</details>

<details>
<summary><b>"Load unpacked" says the manifest file is missing</b></summary>

Select the folder that directly contains `manifest.json`, not a parent folder or the `.zip` file.
</details>

<details>
<summary><b>The single switches are greyed out</b></summary>

That is expected while **Everything** or Presentation Mode is on. Choose **Custom** to pick single items.
</details>

## 🗺️ Roadmap

- [x] Keyboard shortcuts
- [x] Mask when idle or when the window loses focus
- [x] Adjustable blur strength
- [x] Presentation Mode and live check
- [ ] Per-chat rules
- [ ] Schedule
- [ ] Firefox support
- [ ] Chrome Web Store listing

Have an idea? [Request a feature](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/issues/new?template=feature_request.yml).

## 🤝 Contributing

Contributions, bug reports and ideas are very welcome. Please read the [Contributing Guide](CONTRIBUTING.md) before opening a pull request.

## 📄 License

Released under the [MIT License](LICENSE). Free to use, modify and share.

> [!NOTE]
> WA Privacy Pro is an independent project. It is not affiliated with, endorsed by, or sponsored by WhatsApp LLC or Meta Platforms, Inc. "WhatsApp" is a trademark of its respective owner.

## 👤 Author

**Forhad Hossain**

[![Telegram](https://img.shields.io/badge/Telegram-@forhad71-229ED9?style=flat-square&logo=telegram&logoColor=white)](https://t.me/forhad71)
[![GitHub](https://img.shields.io/badge/GitHub-ForhadHossain71-181717?style=flat-square&logo=github)](https://github.com/ForhadHossain71)

<div align="center">

<br>

**If WA Privacy Pro keeps your chats private, please give it a ⭐ on GitHub. It helps others find it.**

</div>
