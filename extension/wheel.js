// Injected into every frame, so annotating works over pages shown in an iframe (Claude artifacts, for example):
// - While annotating, the overlay's catcher covers the window, so the wheel would only scroll the document. Apps
//   that scroll inner panes instead (chat apps, Huddle) or iframes would freeze, so the wheel goes to the innermost
//   pane under the pointer that can still move, and into an iframe by message: a cross-origin frame can't be
//   scrolled from outside.
// - Marks live in the top page, which can't see into a cross-origin frame, so a frame reports how far the content
//   under a point has scrolled (__annotOffset) and says when anything in it scrolls ({ annotScrolled }).
if (!window.__annotScroll) {
  const canScroll = (n, dx, dy) => {
    const s = getComputedStyle(n), open = (v) => /(auto|scroll|overlay)/.test(v);
    return (dy && open(s.overflowY) && (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1)) ||
      (dx && open(s.overflowX) && (dx < 0 ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1));
  };
  const at = (x, y, skip) => document.elementsFromPoint(x, y).find((el) => el !== skip);
  const isFrame = (n) => n?.tagName === 'IFRAME' && n.contentWindow;
  const inside = (f, x, y) => {
    const r = f.getBoundingClientRect();
    return [x - r.left - f.clientLeft, y - r.top - f.clientTop];
  };

  // Scrolls by (dx, dy) pixels at viewport point (x, y), skipping `skip` (the overlay). False if nothing took it.
  window.__annotScroll = (x, y, dx, dy, skip) => {
    const top = document.scrollingElement || document.documentElement;
    for (let n = at(x, y, skip); n && n !== top && n !== document.body; n = n.parentElement) {
      if (isFrame(n)) {
        n.contentWindow.postMessage({ annotScroll: [...inside(n, x, y), dx, dy] }, '*');
        return true;
      }
      if (!canScroll(n, dx, dy)) continue;
      n.scrollBy(dx, dy);
      return true;
    }
    return false;
  };

  // Posts on `port` how far the content under (x, y) inside an iframe has scrolled: [x, y], summed over every pane
  // and frame holding it. False, posting nothing, outside an iframe (the top page's scroll is already in page coordinates).
  window.__annotOffset = (x, y, port, sx = 0, sy = 0, skip) => {
    const n = at(x, y, skip);
    if (!n || (window === top && !isFrame(n))) return false;
    if (window !== top) for (let p = n; p; p = p.parentElement) (sx += p.scrollLeft), (sy += p.scrollTop);
    if (isFrame(n)) n.contentWindow.postMessage({ annotOffset: [...inside(n, x, y), sx, sy] }, '*', [port]);
    else port.postMessage([sx, sy]);
    return true;
  };

  let told = false;
  const tell = () => {
    if (told || window === top) return;
    told = true;
    requestAnimationFrame(() => (told = false));
    parent.postMessage({ annotScrolled: 1 }, '*');
  };
  addEventListener('scroll', tell, { capture: true, passive: true });
  addEventListener('message', (e) => {
    if (e.data?.annotScrolled) return tell(); // from a frame inside this one: pass it up
    if (e.source !== parent) return;
    const a = e.data?.annotScroll, o = e.data?.annotOffset;
    if (a && !window.__annotScroll(...a)) scrollBy(a[2], a[3]); // no inner pane can move: the frame's document scrolls
    if (o && e.ports[0]) window.__annotOffset(o[0], o[1], e.ports[0], o[2], o[3]);
  });
}
