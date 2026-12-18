importScripts('lib.js');

const MENU_ID = 'calculate-selection';

function setup() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: chrome.i18n.getMessage('menuTitle'),
      contexts: ['selection'],
    });
  });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}

chrome.runtime.onInstalled.addListener(setup);

// Chrome's selectionText turns line breaks into spaces, so read the selection
// in the page first (activeTab is granted by the menu click). Fall back to
// selectionText on pages where scripting is blocked (chrome://, Web Store, PDF viewer).
async function readSelection(info, tab) {
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [info.frameId || 0] },
      func: () => getSelection().toString(),
    });
    if (result && result.result) return result.result;
  } catch (_) {}
  return info.selectionText || '';
}

// Id of the newest menu click. An older, slower click must not overwrite or clear a newer note.
let latestId = null;

async function handleMenuClick(info, tab) {
  if (info.menuItemId !== MENU_ID) return;
  const id = String(Date.now()) + Math.random();
  latestId = id;
  // sidePanel.open must run synchronously inside the user gesture, before any await.
  chrome.sidePanel.open({ windowId: tab.windowId });
  // Tell the panel a note is coming so it does not load the app twice.
  const reading = chrome.storage.session
    .set({ pending: { id, windowId: tab.windowId, status: 'reading', ts: Date.now() } })
    .catch(() => {});
  const selection = await readSelection(info, tab);
  await reading;
  if (latestId !== id) return;
  if (!selection) {
    await chrome.storage.session.remove('pending');
    return;
  }
  // Do not store an oversized selection: it could exceed the session storage quota.
  const note = NC.buildNote(selection, info.pageUrl);
  const pending = { id, windowId: tab.windowId, status: 'ready', ts: Date.now() };
  if (NC.byteLength(note) > NC.MAX_NOTE_BYTES) pending.tooLong = true;
  else pending.text = note;
  try {
    await chrome.storage.session.set({ pending });
  } catch (_) {}
}

chrome.contextMenus.onClicked.addListener(handleMenuClick);
