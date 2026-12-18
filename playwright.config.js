const { defineConfig } = require('@playwright/test');

// Extensions need the full Chromium build, not the headless shell.
// Set PLAYWRIGHT_BROWSERS_PATH to a folder that holds it (see README).
module.exports = defineConfig({
  testDir: 'tests',
  workers: 1,
  timeout: 60000,
  reporter: 'list',
});
