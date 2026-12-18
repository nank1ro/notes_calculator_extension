const { test, expect, routeApp, APP } = require('./fixtures');

async function setPending(ext, pending) {
  await ext.sw.evaluate((v) => chrome.storage.session.set({ pending: v }), pending);
}
const getPending = (ext) => ext.sw.evaluate(() => chrome.storage.session.get('pending').then((r) => r.pending));
const winId = (ext) => ext.sw.evaluate(() => chrome.windows.getCurrent().then((w) => w.id));
const fresh = (extra) => ({ id: '1', ts: Date.now(), status: 'ready', ...extra });

test('toolbar open loads the app with source only', async ({ ext }) => {
  await routeApp(ext.ctx);
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#error')).toBeHidden();
  await expect(page.locator('iframe')).toHaveAttribute('allow', 'clipboard-write; clipboard-read');
});

test('a pending note is imported once and then cleared', async ({ ext }) => {
  const hits = [];
  await routeApp(ext.ctx, { hits });
  await setPending(ext, fresh({ windowId: await winId(ext), text: '// from example.com\n12 + 30' }));
  const first = await ext.ctx.newPage();
  await first.goto(ext.panelUrl);
  const src = await first.locator('iframe').getAttribute('src');
  expect(src.startsWith(`${APP}/#note=`)).toBe(true);
  expect(src.endsWith('&source=chrome-extension')).toBe(true);
  await expect.poll(() => getPending(ext)).toBeUndefined();
  // Second panel (for example the toolbar button later): no re-import.
  const second = await ext.ctx.newPage();
  await second.goto(ext.panelUrl);
  await expect(second.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
});

test('a stale pending note is ignored and cleared', async ({ ext }) => {
  await routeApp(ext.ctx);
  await setPending(ext, fresh({ windowId: await winId(ext), text: 'old', ts: Date.now() - 120000 }));
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
  expect(await getPending(ext)).toBeUndefined();
});

test('panel opened before the note is stored loads the app once', async ({ ext }) => {
  const hits = [];
  await routeApp(ext.ctx, { hits });
  await setPending(ext, fresh({ windowId: await winId(ext), status: 'reading' }));
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await page.waitForTimeout(500);
  expect(await page.locator('iframe').count()).toBe(0);
  const windowId = await winId(ext);
  await ext.sw.evaluate((w) => chrome.storage.session.set({
    pending: { id: '1', windowId: w, ts: Date.now(), status: 'ready', text: '5 + 5' },
  }), windowId);
  await expect(page.locator('iframe')).toHaveAttribute('src', /#note=/);
  await expect.poll(() => getPending(ext)).toBeUndefined();
  expect(hits).toEqual([`${APP}/`]);
});

test('a second selection while the panel is open reloads the app with the new note', async ({ ext }) => {
  const hits = [];
  await routeApp(ext.ctx, { hits });
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('iframe')).toHaveAttribute('src', /\?source=/);
  const windowId = await winId(ext);
  await ext.sw.evaluate((w) => chrome.storage.session.set({
    pending: { id: '2', windowId: w, ts: Date.now(), status: 'ready', text: '1 + 1' },
  }), windowId);
  await expect(page.locator('iframe')).toHaveAttribute('src', /#note=/);
  // Real navigation: the new frame document ran and reports the note URL.
  await expect.poll(() => page.frames().some((f) => f.url().includes('#note='))).toBe(true);
  const frame = page.frames().find((f) => f.url().includes('#note='));
  await expect(frame.locator('#u')).toContainText('#note=');
  // Two real document loads: the toolbar URL, then the note URL (the fragment is not sent).
  expect(hits).toEqual([`${APP}/?source=chrome-extension`, `${APP}/`]);
});

test('an over-limit note shows the message and does not load the app', async ({ ext }) => {
  const hits = [];
  await routeApp(ext.ctx, { hits });
  await setPending(ext, fresh({ windowId: await winId(ext), text: 'a'.repeat(4100) }));
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('#error-message')).toHaveText('Selection too long (max 4 KB of text)');
  await expect(page.locator('#retry')).toBeHidden();
  expect(await page.locator('iframe').count()).toBe(0);
  expect(hits).toHaveLength(0);
});

test('unreachable app shows the error and Retry recovers', async ({ ext }) => {
  let down = true;
  await routeApp(ext.ctx, { fail: () => down });
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('#error')).toBeVisible();
  await expect(page.locator('#error-message')).toContainText('could not be reached');
  await expect(page.locator('#retry')).toBeFocused();
  down = false;
  await page.locator('#retry').click();
  await expect(page.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
  await expect(page.locator('#error')).toBeHidden();
});

test('context menu handler stores a note from the selection fallback', async ({ ext }) => {
  await routeApp(ext.ctx);
  await ext.sw.evaluate(() => { chrome.sidePanel.open = () => Promise.resolve(); });
  const page = await ext.ctx.newPage();
  await page.goto(`${APP}/`);
  const note = await ext.sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://app.notescalculator.com/*' });
    await handleMenuClick(
      { menuItemId: 'calculate-selection', selectionText: 'flattened text', pageUrl: 'https://shop.example.org/cart' },
      tab,
    );
    return (await chrome.storage.session.get('pending')).pending;
  });
  expect(note.status).toBe('ready');
  // The stub page has no selection, so the selectionText fallback is used.
  expect(note.text).toBe('// from shop.example.org\nflattened text');
});

test('context menu handler keeps line breaks from the page selection', async ({ ext }) => {
  await ext.ctx.route(`${APP}/**`, (route) => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><body><pre id="t">line one 10\nline two 20</pre>' +
      '<script>getSelection().selectAllChildren(document.getElementById("t"))</script>',
  }));
  await ext.sw.evaluate(() => { chrome.sidePanel.open = () => Promise.resolve(); });
  const page = await ext.ctx.newPage();
  await page.goto(`${APP}/`);
  const note = await ext.sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://app.notescalculator.com/*' });
    await handleMenuClick(
      { menuItemId: 'calculate-selection', selectionText: 'line one 10 line two 20', pageUrl: tab.url, frameId: 0 },
      tab,
    );
    return (await chrome.storage.session.get('pending')).pending;
  });
  expect(note.text).toBe('// from app.notescalculator.com\nline one 10\nline two 20');
});

test('a pending note for another window is not imported or removed', async ({ ext }) => {
  await routeApp(ext.ctx);
  const other = (await winId(ext)) + 999;
  await setPending(ext, fresh({ windowId: other, text: '9 + 9' }));
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
  expect((await getPending(ext)).text).toBe('9 + 9');
  // A later note for another window also leaves this panel alone.
  await setPending(ext, fresh({ id: '3', windowId: other, text: '8 + 8' }));
  await page.waitForTimeout(300);
  await expect(page.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
  expect((await getPending(ext)).text).toBe('8 + 8');
});

test('a late probe after an error does not add the app behind the error', async ({ ext }) => {
  await ext.ctx.route(`${APP}/**`, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.fulfill({
      status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<p>x</p>',
    });
  });
  const page = await ext.ctx.newPage();
  const probe = page.waitForRequest((r) => r.url().startsWith(`${APP}/`) && r.method() === 'HEAD');
  await page.goto(ext.panelUrl);
  await probe;
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.locator('#error')).toBeVisible();
  await page.waitForTimeout(2500);
  expect(await page.locator('iframe').count()).toBe(0);
});

test('an older menu click cannot override a newer one', async ({ ext }) => {
  await routeApp(ext.ctx);
  await ext.sw.evaluate(() => { chrome.sidePanel.open = () => Promise.resolve(); });
  const page = await ext.ctx.newPage();
  await page.goto(`${APP}/`);
  const note = await ext.sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://app.notescalculator.com/*' });
    const orig = chrome.scripting.executeScript;
    // The older click reads slowly and finds nothing; the newer one is quick.
    chrome.scripting.executeScript = () => new Promise((r) => setTimeout(() => r([{ result: '' }]), 300));
    const older = handleMenuClick({ menuItemId: 'calculate-selection', pageUrl: tab.url }, tab);
    chrome.scripting.executeScript = orig;
    await handleMenuClick({ menuItemId: 'calculate-selection', selectionText: 'newer', pageUrl: tab.url }, tab);
    await older;
    return (await chrome.storage.session.get('pending')).pending;
  });
  expect(note.text).toContain('newer');
  expect(note.windowId).toEqual(expect.any(Number));
});

test('offline while waiting for a selection shows Retry, which opens the app', async ({ ext }) => {
  await routeApp(ext.ctx);
  await setPending(ext, fresh({ windowId: await winId(ext), status: 'reading' }));
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.locator('#error-message')).toHaveText('You are offline.');
  // The wait timer (5 s) must not replace the error later.
  await page.waitForTimeout(5600);
  await expect(page.locator('#error-message')).toHaveText('You are offline.');
  expect(await page.locator('iframe').count()).toBe(0);
  await page.locator('#retry').click();
  await expect(page.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
});

test('too-long selection while the app is open offers a way back to the app', async ({ ext }) => {
  await routeApp(ext.ctx);
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('iframe')).toHaveAttribute('src', /\?source=/);
  await setPending(ext, fresh({ windowId: await winId(ext), tooLong: true }));
  await expect(page.locator('#error-message')).toHaveText('Selection too long (max 4 KB of text)');
  await expect(page.locator('#retry')).toBeHidden();
  await expect(page.locator('#open-app')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('iframe')).toHaveAttribute('src', `${APP}/?source=chrome-extension`);
  await expect(page.locator('#error')).toBeHidden();
});

test('an HTTP error from the app shows the error state', async ({ ext }) => {
  await ext.ctx.route(`${APP}/**`, (route) => route.fulfill({
    status: 503, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: 'down',
  }));
  const page = await ext.ctx.newPage();
  await page.goto(ext.panelUrl);
  await expect(page.locator('#error-message')).toContainText('could not be reached');
  await expect(page.locator('#retry')).toBeVisible();
  expect(await page.locator('iframe').count()).toBe(0);
});

test('an oversized selection is stored as a too-long marker without text', async ({ ext }) => {
  await routeApp(ext.ctx);
  await ext.sw.evaluate(() => { chrome.sidePanel.open = () => Promise.resolve(); });
  const page = await ext.ctx.newPage();
  await page.goto(`${APP}/`);
  const note = await ext.sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://app.notescalculator.com/*' });
    await handleMenuClick(
      { menuItemId: 'calculate-selection', selectionText: 'a'.repeat(5000), pageUrl: tab.url },
      tab,
    );
    return (await chrome.storage.session.get('pending')).pending;
  });
  expect(note.status).toBe('ready');
  expect(note.tooLong).toBe(true);
  expect(note.text).toBeUndefined();
});

test('a rejected storage write does not leave an unhandled rejection', async ({ ext }) => {
  await routeApp(ext.ctx);
  await ext.sw.evaluate(() => { chrome.sidePanel.open = () => Promise.resolve(); });
  const page = await ext.ctx.newPage();
  await page.goto(`${APP}/`);
  const result = await ext.sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ url: 'https://app.notescalculator.com/*' });
    const unhandled = [];
    addEventListener('unhandledrejection', (e) => unhandled.push(String(e.reason)));
    const orig = chrome.storage.session.set;
    chrome.storage.session.set = () => Promise.reject(new Error('quota'));
    try {
      await handleMenuClick({ menuItemId: 'calculate-selection', selectionText: '1+1', pageUrl: tab.url }, tab);
    } finally {
      chrome.storage.session.set = orig;
    }
    await new Promise((r) => setTimeout(r, 100));
    return unhandled;
  });
  expect(result).toEqual([]);
});
