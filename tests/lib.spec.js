const { test, expect } = require('./fixtures');

// lib.js is loaded in the extension's own panel page, so the tests run the shipped code.
async function withLib(ext, fn, arg) {
  const p = await ext.ctx.newPage();
  await p.route('https://app.notescalculator.com/**', (r) => r.fulfill({ status: 200, body: '', headers: { 'access-control-allow-origin': '*' } }));
  await p.goto(ext.panelUrl);
  const result = await p.evaluate(fn, arg);
  await p.close();
  return result;
}

test('panel URL for the toolbar and for a selection', async ({ ext }) => {
  const urls = await withLib(ext, () => ({
    toolbar: NC.panelUrl(null),
    note: NC.panelUrl('hello'),
  }));
  expect(urls.toolbar).toBe('https://app.notescalculator.com/?source=chrome-extension');
  expect(urls.note).toBe('https://app.notescalculator.com/#note=aGVsbG8&source=chrome-extension');
});

test('base64url encoding matches Node for accents, CJK, emoji and newlines', async ({ ext }) => {
  const samples = ['café à ü', '你好 世界', '😀💰 5€', 'a\nb\r\n\nc', '??>>~~ ///+++'];
  const out = await withLib(ext, (s) => s.map((t) => NC.toBase64Url(t)), samples);
  out.forEach((e, i) => expect(e).toBe(Buffer.from(samples[i], 'utf8').toString('base64url')));
  const url = await withLib(ext, () => NC.noteUrl('café'));
  expect(url).toBe('https://app.notescalculator.com/#note=Y2Fmw6k&source=chrome-extension');
});

test('4096 byte limit counts UTF-8 bytes, header included', async ({ ext }) => {
  const r = await withLib(ext, () => {
    const header = '// from example.com\n';
    const hb = NC.byteLength(header);
    const url = 'https://example.com/page';
    const note = (sel) => NC.buildNote(sel, url);
    const ok = (n) => NC.noteUrl(n) !== null;
    return {
      ascii4096: ok(note('a'.repeat(4096 - hb))),
      ascii4097: ok(note('a'.repeat(4097 - hb))),
      // 2-byte chars: header is 20 bytes, so 4076 bytes of selection is exactly 4096
      accent4096: ok(note('é'.repeat((4096 - hb) / 2))),
      accent4098: ok(note('é'.repeat((4096 - hb) / 2 + 1))),
      // 4-byte emoji
      emoji4096: ok(note('😀'.repeat((4096 - hb) / 4))),
      emoji4100: ok(note('😀'.repeat((4096 - hb) / 4 + 1))),
      // 3-byte CJK: 4076 is not divisible by 3, so use 1358 chars (4074) + 'aa'
      cjk4096: ok(note('你'.repeat(1358) + 'aa')),
      cjk4097: ok(note('你'.repeat(1358) + 'aaa')),
      headerBytes: hb,
    };
  });
  expect(r.headerBytes).toBe(20);
  expect(r).toMatchObject({
    ascii4096: true, ascii4097: false,
    accent4096: true, accent4098: false,
    emoji4096: true, emoji4100: false,
    cjk4096: true, cjk4097: false,
  });
});

test('header line is omitted when the page URL is missing or unusable', async ({ ext }) => {
  const r = await withLib(ext, () => [
    NC.buildNote('1+1', 'https://www.example.com/a?b=1'),
    NC.buildNote('1+1', undefined),
    NC.buildNote('1+1', 'not a url'),
    NC.buildNote('1+1', 'file:///tmp/x.html'),
  ]);
  expect(r).toEqual(['// from www.example.com\n1+1', '1+1', '1+1', '1+1']);
});
