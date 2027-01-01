# Contributing to WA Privacy Pro

Thanks for taking the time to contribute! Every bug report, idea and pull request makes the extension better.

## Ways to help

- 🐛 **Report a bug**: [open a bug report](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/issues/new?template=bug_report.yml).
- 💡 **Suggest a feature**: [open a feature request](https://github.com/ForhadHossain71/whatsapp-web-privacy-blur/issues/new?template=feature_request.yml).
- 🔧 **Fix something**: pick an open issue and send a pull request.
- ⭐ **Star the repo** so more people can find it.

## Development setup

The extension is plain HTML, CSS and JavaScript. Only `content/mask.css` is generated: run `node tools/build.mjs` after editing `content/selectors.js`.

1. Fork the repository and clone your fork:
   ```bash
   git clone https://github.com/<your-username>/whatsapp-web-privacy-blur.git
   ```
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the cloned folder.
3. Make your changes.
4. Click **↻ reload** on the extension card and refresh `web.whatsapp.com` to test.
5. Run `node tests/run.mjs`. It needs Chrome or another Chromium browser; set `CHROME_PATH` if yours is not found.

## Guidelines

- **Keep it lightweight.** No frameworks, bundlers or third-party libraries.
- **Privacy first.** Never add analytics, remote code, or network requests.
- **Request the fewest permissions possible.** Explain any new permission in your pull request.
- **Match the design system.** Use the color tokens in `ui.css` so both light and dark themes keep working.
- **Test both themes** in the popup and the settings page, in English and Bangla.
- **WhatsApp selectors change often.** Update them only in `content/selectors.js`, and prefer stable attributes (like `role` and `data-testid`) over generated class names.

## Commit messages

Use short, descriptive messages in the imperative mood, ideally following [Conventional Commits](https://www.conventionalcommits.org/):

```text
feat: add keyboard shortcut to toggle blur
fix: blur group participant names in chat header
docs: update installation steps for Edge
```

## Pull request checklist

- [ ] `node tests/run.mjs` passes
- [ ] Tested in Chrome (and Edge if possible)
- [ ] Works in both light and dark themes
- [ ] No new permissions, or they are explained
- [ ] `CHANGELOG.md` updated under **Unreleased**
- [ ] Screenshots attached for any UI change

## Code of conduct

Be kind, respectful and constructive. Harassment or personal attacks of any kind are not tolerated.
