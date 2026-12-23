// The management page's server: reads the store, and only this machine's own pages can change it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as store from '../lib/store.js';
import { pathToFileURL } from 'node:url';
import { serve } from '../lib/web.js';

test('lists marks, refuses other hosts and headerless changes, and deletes', async (t) => {
  process.env.ANNOT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'annot-web-'));
  const page = 'http://localhost:5173/plan';
  const m = store.save({ url: page, title: 'P', kind: 'box', text: 'hi', box: { x: 1, y: 2, w: 30, h: 40 } }, 'cG5n');
  const server = serve(0, false);
  await once(server, 'listening');
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  const { marks } = await (await fetch(`${base}/api/marks`)).json();
  assert.deepEqual(marks.map((x) => [x.id, x.host]), [[m.id, 'localhost:5173']]);
  assert.equal(store.pull()[0].new, true, 'the page does not count as a pull');
  assert.equal((await fetch(`${base}/shot/localhost%3A5173/${m.id}.png`)).status, 200);
  // fetch won't send a custom Host header, so this one goes through node:http.
  const [rebound] = await once(http.get(`${base}/api/marks`, { headers: { host: 'evil.example' } }), 'response');
  assert.equal(rebound.statusCode, 403);
  rebound.resume();
  assert.equal((await post('/api/delete', { url: page, id: m.id })).status, 404, 'no x-annot header');
  assert.equal(store.list(page).marks.length, 1);
  assert.equal((await post('/api/delete', { url: page, id: m.id }, { 'x-annot': '1' })).status, 200);
  assert.equal(store.list(page).marks.length, 0);
});

test('opens a marked local file, and nothing else', async (t) => {
  const dir = (process.env.ANNOT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'annot-open-')));
  const file = path.join(dir, 'a plan.html');
  fs.writeFileSync(file, '<p>hi');
  const url = pathToFileURL(file).href;
  const mark = (u) => store.save({ url: u, title: 'P', kind: 'box', text: 'hi', box: { x: 1, y: 2, w: 30, h: 40 } }, 'cG5n');
  mark(url);
  mark('https://example.com/');
  const opened = [];
  const server = serve(0, false, async (u) => opened.push(u));
  await once(server, 'listening');
  t.after(() => server.close());
  const open = async (u, headers = { 'x-annot': '1' }) =>
    (await fetch(`http://127.0.0.1:${server.address().port}/api/open`, { method: 'POST', headers, body: JSON.stringify({ url: u }) })).status;

  assert.equal(await open(url), 200);
  assert.equal(await open(url, {}), 404, 'no x-annot header');
  assert.equal(await open('file:///etc/hosts'), 404, 'no marks on it');
  assert.equal(await open('https://example.com/'), 404, 'not a file');
  fs.rmSync(file);
  assert.equal(await open(url), 404, 'deleted since');
  assert.deepEqual(opened, [url]);
});
