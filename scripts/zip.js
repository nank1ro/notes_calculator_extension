// Builds dist/notes-calculator-extension-<version>.zip from src/ only.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const src = path.join(root, 'src');
const { version } = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
const dist = path.join(root, 'dist');
const out = path.join(dist, `notes-calculator-extension-${version}.zip`);

fs.mkdirSync(dist, { recursive: true });
fs.rmSync(out, { force: true });
execFileSync('zip', ['-r', '-X', out, '.', '-x', '*.DS_Store'], { cwd: src, stdio: 'inherit' });
console.log(`Wrote ${path.relative(root, out)}`);
