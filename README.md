# Notes Calculator for Chrome

Select text on any page, right-click, and choose "Calculate with Notes Calculator".
The text opens as a note in Chrome's side panel. You can also open the panel from
the toolbar button or with `Ctrl+Shift+Y` (`Command+Shift+Y` on Mac) and keep
quick calculation notes there.

## There is no calculator engine in this extension

The extension is a thin shell around https://app.notescalculator.com. The side
panel shows that web app in an iframe. Every calculation, unit, currency and
parsing step runs on app.notescalculator.com. The extension never evaluates an
expression.

What the extension does:

- Adds the context menu item for selected text.
- Reads the selection and builds a note: `// from <hostname>` and the selected text.
- Opens the side panel with `https://app.notescalculator.com/#note=<base64url>&source=chrome-extension`.
- Shows loading, offline and error states with a Retry button.
- Refuses notes over 4096 bytes of UTF-8 text (the app has the same limit). The limit applies to the whole imported note, including the `// from <hostname>` line.

See [PRIVACY.md](PRIVACY.md) for what data goes where.

## Permissions

| Permission | Why |
| --- | --- |
| `sidePanel` | Show the app in Chrome's side panel. |
| `contextMenus` | Add "Calculate with Notes Calculator" to the menu for selected text. |
| `storage` | Hold the pending note in `chrome.storage.session` (memory only) between the menu click and the panel. |
| `activeTab` | Read the selection of the tab where you used the menu. Granted only on that click. |
| `scripting` | Run `getSelection().toString()` once in that tab to keep line breaks. |
| Host `https://app.notescalculator.com/*` | Check that the app is reachable before loading it. |

The embedded app may write to the clipboard (to copy results) and ask to read it (for its Paste button). Chrome asks you before any read.

There are no content scripts, no other hosts, no remote code and no analytics.

## Load unpacked

1. Open `chrome://extensions`.
2. Turn on Developer mode.
3. Click "Load unpacked" and choose the `src/` folder.

## Develop

```
npm install
npm test
npm run zip
```

`npm test` runs Playwright tests. Extensions need the full Chromium build, not
the headless shell. If it is not installed, set `PLAYWRIGHT_BROWSERS_PATH` to a
folder with enough space and run `npx playwright install chromium`. The tests
route app.notescalculator.com to a local stub, so they work offline.

`npm run zip` writes `dist/notes-calculator-extension-<version>.zip` with the
contents of `src/` only.

## License

MIT. See [LICENSE](LICENSE).
