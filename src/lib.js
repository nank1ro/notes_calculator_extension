// Shared helpers for the service worker and the side panel.
// This file only builds URLs and notes. It never evaluates an expression:
// every calculation happens inside https://app.notescalculator.com.
(function (root) {
  const APP_ORIGIN = 'https://app.notescalculator.com';
  const SOURCE = 'chrome-extension';
  const MAX_NOTE_BYTES = 4096;
  const TOO_LONG_MESSAGE = 'Selection too long (max 4 KB of text)';
  // A pending note older than this is ignored (the panel never opened for it).
  const PENDING_TTL_MS = 30000;

  const encoder = new TextEncoder();

  function byteLength(text) {
    return encoder.encode(text).length;
  }

  function toBase64Url(text) {
    let binary = '';
    for (const b of encoder.encode(text)) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // Returns the page hostname, or '' when the URL is missing, unparsable or not http(s).
  function hostnameOf(pageUrl) {
    try {
      const url = new URL(pageUrl);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.hostname : '';
    } catch (_) {
      return '';
    }
  }

  function buildNote(selection, pageUrl) {
    const host = hostnameOf(pageUrl);
    return host ? `// from ${host}\n${selection}` : selection;
  }

  function toolbarUrl() {
    return `${APP_ORIGIN}/?source=${SOURCE}`;
  }

  // Returns null when the note is over the byte limit.
  function noteUrl(note) {
    if (byteLength(note) > MAX_NOTE_BYTES) return null;
    return `${APP_ORIGIN}/#note=${toBase64Url(note)}&source=${SOURCE}`;
  }

  // note === null means "open the app without a note".
  function panelUrl(note) {
    return note === null ? toolbarUrl() : noteUrl(note);
  }

  root.NC = {
    APP_ORIGIN, SOURCE, MAX_NOTE_BYTES, TOO_LONG_MESSAGE, PENDING_TTL_MS,
    byteLength, toBase64Url, hostnameOf, buildNote, toolbarUrl, noteUrl, panelUrl,
  };
})(globalThis);
