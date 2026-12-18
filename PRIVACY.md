# Privacy notice

This notice covers the Notes Calculator Chrome extension.

## What the extension collects

Nothing. The extension has no server, no analytics and no tracking. It does not
store anything on any server.

## What happens when you use it

When you choose "Calculate with Notes Calculator" on selected text, the extension sends two things to
https://app.notescalculator.com:

- the text you selected, and
- the hostname of the page (for example `example.com`), as a comment line above the text.

Both travel in the URL fragment (the part after `#`). Your browser does not send
the fragment to the server in the request. The Notes Calculator web app reads it
on your device when it starts.

From that point, the web app handles the data under its own privacy policy:
https://notescalculator.com/privacy-policy/. That policy covers the app's
analytics, accounts and sync.

When you open the panel from the toolbar button or the keyboard shortcut, the
extension loads the app with no text.

## Local storage

The extension uses `chrome.storage.session` to hold the pending note. This storage
lives in the browser's memory only. The extension never writes it to disk and
never sends it anywhere. The note stays there until the side panel imports it
(the panel then deletes it) or until the browser closes.

## Permissions

See the README for each permission and why the extension needs it.
