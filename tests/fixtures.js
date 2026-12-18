const { test: base, chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EXT = path.resolve(__dirname, '../src');
const APP = 'https://app.notescalculator.com';

// Stub for the app. The page reports its own URL in the title, so tests can read it.
const STUB = '<!doctype html><title>stub</title><body><p id="u"></p>' +
  '<script>document.getElementById("u").textContent = location.href;</script>';

async function routeApp(ctx, { hits, fail } = {}) {
  await ctx.route(`${APP}/**`, (route) => {
    if (fail && fail()) return route.abort('connectionrefused');
    if (hits && route.request().method() === 'GET') hits.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      headers: { 'access-control-allow-origin': '*' },
      body: STUB,
    });
  });
}

const test = base.extend({
  ext: async ({}, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-ext-'));
    const ctx = await chromium.launchPersistentContext(dir, {
      channel: 'chromium',
      headless: true,
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    const id = sw.url().split('/')[2];
    await use({ ctx, sw, id, panelUrl: `chrome-extension://${id}/sidepanel.html` });
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  },
});

module.exports = { test, expect, routeApp, APP };
