// A sticky header or a dialog over a marked spot hides the mark until it's clear; a mark on the header itself stays.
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

const PAGE = `<!doctype html><body style="margin:0;height:3000px">
  <header style="position:sticky;top:0;height:80px;background:#fff"><h1 id="logo" style="margin:0;width:200px">Site</h1></header>
  <p id="para" style="margin:220px 40px 0;width:300px">Some text to mark</p>
  <div id="veil" style="position:fixed;inset:0;display:none"></div></body>`;

test('marks hide under pinned elements they were not drawn on', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'annot-cover-'));
  const profile = path.join(tmp, 'profile');
  const wrapper = path.join(tmp, 'annot-host');
  fs.writeFileSync(wrapper, `#!/bin/sh\nANNOT_DIR="${path.join(tmp, 'store')}" exec "${process.execPath}" "${repo}/bin/annot.js" "$@"\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(profile, 'NativeMessagingHosts'), { recursive: true });
  fs.writeFileSync(
    path.join(profile, 'NativeMessagingHosts', 'com.asaeed.annot.json'),
    JSON.stringify({ name: 'com.asaeed.annot', description: 'annot test', path: wrapper, type: 'stdio', allowed_origins: [`chrome-extension://${extensionId()}/`] }),
  );
  const server = http.createServer((_, res) => res.end(PAGE)).listen(0);
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    viewport: { width: 800, height: 600 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  t.after(async () => {
    await context.close();
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const page = await context.newPage();
  await page.goto(`http://localhost:${server.address().port}/`);
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['overlay.js'] });
  });
  // The numbers of the marks drawn; the overlay's shadow root is closed.
  const shown = () => sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => [...chrome.dom.openOrClosedShadowRoot(document.querySelector('annot-root')).querySelectorAll('.num')].map((n) => n.textContent).sort().join(),
    });
    return r.result;
  });
  const until = async (want, why) => {
    let got;
    for (let i = 0; i < 40 && (got = await shown()) !== want; i++) await page.waitForTimeout(50);
    assert.equal(got, want, why);
  };
  const box = async (sel, note) => {
    const r = await page.locator(sel).boundingBox();
    await page.mouse.move(r.x + 2, r.y + 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width - 4, r.y + r.height - 2, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.type(note);
    await page.keyboard.press('Enter');
  };
  await box('#logo', 'bigger');
  await until('1');
  await page.waitForTimeout(600); // Chromium's screenshot quota
  await box('#para', 'reword');
  await until('1,2');

  await page.evaluate(() => scrollTo(0, 280));
  await until('1', 'the paragraph is under the header; the header mark stays');
  await page.evaluate(() => scrollTo(0, 400));
  await page.waitForTimeout(700);
  await until('1', 'still hidden once scrolled past the top, where its note would hang over the header');
  await page.evaluate(() => scrollTo(0, 0));
  await until('1,2', 'clear again');

  const veil = (css) => page.evaluate((c) => (document.querySelector('#veil').style.cssText += c), css);
  await veil('display:block');
  await page.waitForTimeout(700);
  await until('1,2', 'a see-through layer hides nothing');
  await veil('background:#fff');
  await until('', 'a dialog over everything, with no scroll');
});

function extensionId() {
  const { key } = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}
