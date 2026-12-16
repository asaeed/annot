// While annotating, the wheel still scrolls a page shown in a cross-origin iframe (as Claude artifacts are).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const ext = path.join(import.meta.dirname, '..', 'extension');

test('the wheel scrolls a cross-origin iframe under the overlay', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'annot-wheel-'));
  const inner = http.createServer((_, res) => res.end('<!doctype html><body style="height:5000px">tall</body>')).listen(0);
  // localhost vs 127.0.0.1: different origins, so the top page can't scroll the frame itself.
  const outer = http.createServer((_, res) => res.end(`<!doctype html><body style="margin:0;overflow:hidden">
    <iframe src="http://127.0.0.1:${inner.address().port}/" style="border:0;width:100vw;height:100vh"></iframe></body>`)).listen(0);
  const context = await chromium.launchPersistentContext(tmp, {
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
  await page.frames()[1].waitForLoadState();
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  // Same as background.js inject(), i.e. pressing ⌥A.
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['wheel.js'] });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['overlay.js'] });
  });

  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 400);
  const frame = page.frames()[1];
  for (let i = 0; i < 20 && (await frame.evaluate(() => scrollY)) === 0; i++) await page.waitForTimeout(50);
  assert.equal(await frame.evaluate(() => scrollY), 400);
});
