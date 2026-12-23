// A page shown in a cross-origin iframe (as Claude artifacts are): while annotating, the wheel still scrolls it,
// and a mark drawn over it moves with its content, and hides once scrolled out of the frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const repo = path.join(import.meta.dirname, '..');
const ext = path.join(repo, 'extension');

test('the wheel scrolls a cross-origin iframe and marks over it follow', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'annot-wheel-'));
  const store = path.join(tmp, 'store');
  const profile = path.join(tmp, 'profile');
  const wrapper = path.join(tmp, 'annot-host');
  fs.writeFileSync(wrapper, `#!/bin/sh\nANNOT_DIR="${store}" exec "${process.execPath}" "${repo}/bin/annot.js" "$@"\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(profile, 'NativeMessagingHosts'), { recursive: true });
  fs.writeFileSync(
    path.join(profile, 'NativeMessagingHosts', 'com.asaeed.annot.json'),
    JSON.stringify({ name: 'com.asaeed.annot', description: 'annot test', path: wrapper, type: 'stdio', allowed_origins: [`chrome-extension://${extensionId()}/`] }),
  );

  const inner = http.createServer((_, res) => res.end('<!doctype html><body style="height:5000px">tall</body>')).listen(0);
  // localhost vs 127.0.0.1: different origins, so the top page can't scroll or see into the frame.
  const outer = http.createServer((_, res) => res.end(`<!doctype html><body style="margin:0;overflow:hidden">
    <iframe src="http://127.0.0.1:${inner.address().port}/" style="border:0;width:100vw;height:100vh"></iframe></body>`)).listen(0);
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 800, height: 600 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  t.after(async () => {
    await context.close();
    inner.close();
    outer.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const page = await context.newPage();
  await page.goto(`http://localhost:${outer.address().port}/`);
  const frame = page.frames()[1];
  await frame.waitForLoadState();
  await frame.evaluate(() => scrollTo(0, 100));
  await page.mouse.click(400, 300); // focus starts inside the frame, as after clicking in an artifact
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  // Same as background.js inject(), i.e. pressing ⌥A.
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['wheel.js'] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['overlay.js'] });
  });
  // Input is routed to frames by what was last painted: wait for the overlay to be on screen.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const until = async (fn, want) => {
    let got;
    for (let i = 0; i < 40 && JSON.stringify((got = await fn())) !== JSON.stringify(want); i++) await page.waitForTimeout(50);
    assert.deepEqual(got, want);
  };
  // Where the overlay draws the saved mark's box (null if hidden); the overlay's shadow root is closed.
  const drawnBox = () => sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const b = chrome.dom.openOrClosedShadowRoot(document.querySelector('annot-root')).querySelector('.box:not(.draft)');
        return b && [b.style.left, b.style.top];
      },
    });
    return r.result;
  });

  await page.mouse.move(300, 200);
  await page.mouse.down();
  await page.mouse.move(500, 260, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.type('fix this');
  await page.keyboard.press('Enter');
  await until(drawnBox, ['300px', '200px']);
  const dir = path.join(store, 'localhost:' + outer.address().port);
  const file = () => fs.existsSync(dir) && fs.readdirSync(dir).find((f) => /^[a-z0-9]+\.json$/.test(f));
  await until(() => !!file(), true);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, file()), 'utf8'));
  assert.deepEqual(saved.frame, [0, 100], 'how far the frame had scrolled when drawn');

  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 150);
  await until(() => frame.evaluate(() => scrollY), 250);
  await until(drawnBox, ['300px', '50px']);

  await page.mouse.wheel(0, 400);
  await until(drawnBox, null);
});

function extensionId() {
  const { key } = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}
