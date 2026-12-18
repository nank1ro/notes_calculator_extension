const LOAD_TIMEOUT_MS = 20000;
// How long to wait for the background to finish reading a selection.
const READING_WAIT_MS = 5000;

const stage = document.getElementById('stage');
const loading = document.getElementById('loading');
const errorBox = document.getElementById('error');
const errorMessage = document.getElementById('error-message');
const retry = document.getElementById('retry');
const openApp = document.getElementById('open-app');

let lastUrl = null;
let attempt = 0;
let timer = null;
let waiting = false;
let waitTimer = null;
let windowId = null;

function showLoading() {
  errorBox.hidden = true;
  loading.hidden = false;
}

function showError(message, canRetry, canOpenApp) {
  // Ignore any probe or load still in flight for the attempt that failed.
  attempt++;
  clearTimeout(timer);
  stopWaiting();
  loading.hidden = true;
  stage.replaceChildren();
  errorMessage.textContent = message;
  retry.hidden = !canRetry;
  openApp.hidden = !canOpenApp;
  errorBox.hidden = false;
  if (canRetry) retry.focus();
  else if (canOpenApp) openApp.focus();
}

// Every load builds a fresh iframe. A fragment-only change would not make the app
// re-read #note=, so a new element guarantees a real navigation.
async function load(url) {
  lastUrl = url;
  const mine = ++attempt;
  clearTimeout(timer);
  stage.replaceChildren();
  showLoading();
  if (!navigator.onLine) return showError('You are offline.', true);
  timer = setTimeout(() => {
    if (mine === attempt) showError('Notes Calculator did not load in time.', true);
  }, LOAD_TIMEOUT_MS);
  // iframe load also fires for Chrome's network error page and cannot be told apart
  // cross-origin, so probe reachability first.
  try {
    const res = await fetch(`${NC.APP_ORIGIN}/`, { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (_) {
    if (mine === attempt) showError('Notes Calculator could not be reached. Check your connection.', true);
    return;
  }
  if (mine !== attempt) return;
  const frame = document.createElement('iframe');
  frame.title = 'Notes Calculator';
  frame.allow = 'clipboard-write; clipboard-read';
  frame.addEventListener('load', () => {
    if (mine !== attempt) return;
    clearTimeout(timer);
    loading.hidden = true;
  });
  frame.src = url;
  stage.append(frame);
}

function showTooLong() {
  showError(NC.TOO_LONG_MESSAGE, false, true);
}

function open(note) {
  const url = NC.panelUrl(note);
  if (url === null) return showTooLong();
  load(url);
}

function stopWaiting() {
  waiting = false;
  clearTimeout(waitTimer);
}

// A pending note is imported exactly once: it is removed from storage as it is read.
async function consume(pending) {
  stopWaiting();
  await chrome.storage.session.remove('pending');
  if (pending.tooLong) showTooLong();
  else open(pending.text);
}

function isFresh(pending) {
  return pending && Date.now() - pending.ts < NC.PENDING_TTL_MS;
}

async function start() {
  const { pending } = await chrome.storage.session.get('pending');
  // A note belongs to the window of the menu click. Other windows leave it alone.
  if (pending && pending.windowId !== windowId) return open(null);
  if (isFresh(pending) && pending.status === 'ready') return consume(pending);
  if (isFresh(pending) && pending.status === 'reading') {
    waiting = true;
    waitTimer = setTimeout(() => {
      if (waiting) { stopWaiting(); open(null); }
    }, READING_WAIT_MS);
    return;
  }
  if (pending) await chrome.storage.session.remove('pending');
  open(null);
}

chrome.storage.session.onChanged.addListener((changes) => {
  const change = changes.pending;
  if (!change || windowId === null) return;
  const pending = change.newValue;
  if (pending && pending.windowId !== windowId) return;
  if (pending && pending.status === 'ready' && isFresh(pending)) consume(pending);
  else if (!pending && waiting) { stopWaiting(); open(null); }
});

retry.addEventListener('click', () => load(lastUrl || NC.toolbarUrl()));
openApp.addEventListener('click', () => load(NC.toolbarUrl()));
window.addEventListener('offline', () => {
  if (!loading.hidden) showError('You are offline.', true);
});

chrome.windows.getCurrent().then((win) => {
  windowId = win.id;
  start();
});
