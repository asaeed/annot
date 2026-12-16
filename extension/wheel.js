// Injected into every frame. While annotating, the overlay's catcher covers the window, so the wheel would only
// scroll the document. Apps that scroll inner panes instead (chat apps, Huddle) or show the page in an iframe
// (Claude artifacts) would freeze, so the wheel goes to the innermost pane under the pointer that can still move,
// and into an iframe by message, since a cross-origin frame can't be scrolled from outside.
if (!window.__annotScroll) {
  const canScroll = (n, dx, dy) => {
    const s = getComputedStyle(n), open = (v) => /(auto|scroll|overlay)/.test(v);
    return (dy && open(s.overflowY) && (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1)) ||
      (dx && open(s.overflowX) && (dx < 0 ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1));
  };
  // Scrolls by (dx, dy) pixels at viewport point (x, y), skipping `skip` (the overlay). False if nothing took it.
  window.__annotScroll = (x, y, dx, dy, skip) => {
    const top = document.scrollingElement || document.documentElement;
    for (let n = document.elementsFromPoint(x, y).find((el) => el !== skip); n && n !== top && n !== document.body; n = n.parentElement) {
      if (n.tagName === 'IFRAME' && n.contentWindow) {
        const r = n.getBoundingClientRect();
        n.contentWindow.postMessage({ annotScroll: [x - r.left - n.clientLeft, y - r.top - n.clientTop, dx, dy] }, '*');
        return true;
      }
      if (!canScroll(n, dx, dy)) continue;
      n.scrollBy(dx, dy);
      return true;
    }
    return false;
  };
  addEventListener('message', (e) => {
    const a = e.source === parent && e.data?.annotScroll;
    if (a && !window.__annotScroll(...a)) scrollBy(a[2], a[3]); // no inner pane can move: the frame's document scrolls
  });
}
