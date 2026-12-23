<h1><img src="docs/logo.png" alt="annot" width="168"></h1>

The simplest browser annotation tool for human–machine communication.

Draw on any page in your browser (Chrome, Brave or Edge) and type a note. Your coding agent reads the note along with exactly what you pointed at, makes the change, and replies under your mark.

![A sample travel plan titled “Nine museums by noon” with the word Nine circled. The note says “Two, and then lunch” and the agent replies “Two museums, then lunch by the river.” Under “Wake up at 5:15”, a second note asks “On vacation??”](docs/hero.png)

Say you're reviewing a plan your agent wrote as HTML, or the app it's building. Instead of describing "the date column in the orders table" in chat, you draw a box around it and type. Your agent (Claude Code, Codex, or anything that can run a command) runs `annot pull` and gets:
- your note;
- the DOM elements you marked, with their selectors and text;
- the exact words under your mark;
- a screenshot of the window with your mark drawn on it, plus a close-up of the mark, so it can see whether you circled, underlined or pointed.

It makes the change and answers with `annot resolve`, or asks you something with `annot reply`, which leaves the mark open. Either shows up in a thread under your mark, where you can answer.

![A sample plant app with two marks. One holds a conversation: the agent asks a question and gets an answer. The other is resolved](docs/thread.png)

- **Nothing to learn:** ⌥A, drag, type, Enter. Shift-drag to circle, underline or draw an arrow.
- **Any page:** local HTML files, localhost, and hosted apps you're signed into.
- **Local:** marks are plain files in `~/.annotations`. There's no server and no account, and nothing to install at runtime beyond Node.

## Install

Requires Chrome, Brave or Edge, and Node 20+, on macOS or Linux.

```sh
git clone https://github.com/asaeed/annot && cd annot
./install.sh host     # lets the extension save marks; puts the `annot` CLI in ~/.local/bin
./install.sh claude   # agent skill for Claude Code; `./install.sh codex` for Codex
./install.sh web      # optional, macOS: the management page at http://localhost:8799, kept running by launchd
```

Then, in your browser:
1. Open the extensions page (`chrome://extensions`, `brave://extensions` or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `extension/` folder.
3. To mark up local HTML files, open annot's **Details** and turn on **Allow access to file URLs**.

`install.sh host` registers the native host with each of these browsers that's installed; run it again if you add one later. The browser starts it without your shell's PATH, so it gets an absolute Node path. It uses fnm's default Node if there is one, otherwise the `node` on your PATH. Set `ANNOT_NODE=/path/to/node` to choose another.

## Use

| | |
|---|---|
| ⌥A or the toolbar icon | annotate mode on/off |
| drag | draw a box |
| Shift + drag | freehand: circle, underline or arrow. Keep Shift-dragging to add strokes to the same drawing |
| Enter / Shift+Enter | save / new line |
| Esc | close the picker or confirmation, cancel the current mark, or leave annotate mode |
| ⌘Z | remove the last stroke of a drawing you're still making, or undo your last save, delete or Clear on this page (refused if an agent has replied since). In a note with text, it undoes typing |
| click a mark | edit its note. Once the agent has replied, type a follow-up instead (or click **Reply…** under the replies); the original note stays as written. **delete** removes the mark |
| drag a mark's number | move the mark; what's under it where you drop it becomes what it points at (⌘Z puts it back) |
| drag a note | move it beside its mark, up to 64px away; it still moves with the mark (⌘Z puts it back) |
| click a note that has replies | fold its thread to one line, showing the reply count and a check once resolved, or open it again |
| ‹ › in the bar | scroll to the previous / next mark, in page order |
| color dot in the bar | pick a color, or one you've used before |
| Clear in the bar | delete every mark on this page, after a confirmation |

annot doesn't try to work out what you drew. A drawing is saved as its strokes, the elements and words within 20px of it, and the screenshot. Your agent looks at the screenshot to tell a circle from an underline or an arrow, the way a person would. So draw whatever makes your point, in as many strokes as you like.

![A sample plan for an offline mode, with an arrow at a step in a diagram, a box around two bars in a schedule, an underlined phrase and a circled banner on a phone sketch](docs/drawings.png)

The bar in the bottom-right corner filters **All** (the default) and **Open**, and its logo opens the [management page](#manage-marks) at this page's marks. The toolbar icon turns into an orange tile with a white nib while annotate mode is on, and the number on its corner is how many marks the page has, open or resolved. Outside annotate mode, marks are hidden. Coming back to the tab (say, from your terminal) picks up the agent's replies; no need to reopen anything.

If the page layout changes after you mark it, for example because the agent edited the page, each mark moves with the element it was drawn on. When a sticky header, cookie bar or dialog covers what you marked, the mark hides until it's clear again.

## Manage marks

`annot web` serves a page listing every page that has marks. For each mark it shows the note, the thread, the screenshot and close-up, and the elements it points at, including the one it follows when the page shifts. **Open page** opens the page you marked, including local files. You can delete marks one at a time or clear a page. The logo at the left end of the bar opens it at the page you're on. `./install.sh web` keeps it running at http://localhost:8799 with a launchd agent. It listens on 127.0.0.1 only.

## With your agent

Tell your agent to "check my annotations". The skill has it run:

```sh
annot pull [url-prefix] [--all]   # open marks as JSON; "new": true means added or changed since the last pull
annot resolve <id> [reply...]     # resolve a mark with a one-line reply
annot reply <id> <text...>        # reply but leave it open, e.g. to ask a question
```

![The underline from the sample plan above, the files it saves and what the agent reads](docs/agent-view.png)

Here's that underline as `annot pull` returns it, trimmed:

```json
{
  "id": "mxznqcv5yvmu",
  "n": 3,
  "url": "http://localhost:5173/plan",
  "kind": "stroke",
  "text": "30 is plenty",
  "quote": "connection. Keep every deleted note for 90 days , then",
  "elements": [
    { "selector": "#keep", "tag": "span", "text": "Keep every deleted note for 90 days", "rect": { "x": 401, "y": 124, "w": 290, "h": 21 } }
  ],
  "status": "open",
  "thread": [],
  "capture": "~/.annotations/localhost:5173/mxznqcv5yvmu.png",
  "zoom": "~/.annotations/localhost:5173/mxznqcv5yvmu-zoom.png",
  "new": true
}
```

`thread` holds the conversation after your note, oldest first: the agent's replies and your follow-ups. Form fields only ever report their placeholder or name, never what's typed in them. [skill.md](skill.md) is the guide the agent follows, and [PLAN.md](PLAN.md) has the full data format.

While you're working on a mark, `annot pull` also returns it as a draft (`status: "draft"`) once you finish a stroke, so the agent can see what you're pointing at before you press Enter.

Codex in `workspace-write` mode can read marks but not write them. Add `~/.annotations` to `writable_roots` under `[sandbox_workspace_write]` in its `config.toml` so `annot resolve` and `annot reply` work without approval prompts.

## How it works

```
page ── overlay.js (content script; marks drawn in a shadow DOM)
          │
        background.js (toggle, screenshot, toolbar icon)
          │ native messaging
        bin/annot.js ── ~/.annotations/<host>/<id>.json + .png + -zoom.png
                                  │
        annot pull / resolve / reply (the same script, run as a CLI)
```

Each mark is one JSON file, so the extension and the CLI never write the same file at once. The browser starts the host only for the moment it needs it, so nothing keeps running in the background.

## Limits

- Chromium browsers only: Chrome, Brave and Edge. Firefox runs extensions differently (no background service worker, its own native messaging setup, and signing to install), so it isn't supported yet.
- Marks follow their element when it moves, but not when it's resized, removed or no longer recognisable. Then they stay where you drew them, and so do marks inside scrolling panels and canvas apps. Marks over an iframe move with what scrolls inside it, and hide once it's scrolled out of the frame. While you annotate, the wheel still scrolls the panel or iframe under the pointer, so apps that scroll inner panes rather than the page (chat apps, for example) and pages shown in an iframe (Claude artifacts, for example) stay usable. A mark under something pinned to the screen hides once its center is covered, all at once rather than at the edge. The element data still tells the agent what you meant.
- Marks are stored per host and path, so routes that differ only by `#hash` share marks.

## Develop

```sh
npm install && npx playwright install chromium   # only needed for the end-to-end test
npm test                                         # store and native host tests, plus an end-to-end run in Chromium
```

During development annot reloads itself. If `manifest.json` or `background.js` has changed on disk, the next ⌥A reloads the extension and then opens annotate mode. `overlay.js` is read fresh on every ⌥A anyway. This needs Developer mode on, which it is if you loaded annot unpacked, and it will be removed before a release.

`design/` has the explorations behind the overlay, icon and logo; open its HTML files in a browser.

## License

MIT
