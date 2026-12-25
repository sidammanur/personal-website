/**
 * A small label under a link that says where it goes. The words are in index.html, tied to each link with
 * aria-describedby, so a screen reader reads them from there. The label on screen is hidden from it.
 */

const DELAY = 150;
/** Space between the link and the label, and between the label and the edge of the window. */
const GAP = 6;
const EDGE = 8;
/** How far the probe cursor hangs below the point it's pointing at. */
const CURSOR_HEIGHT = 26;
/** After a tap, a browser can act as if a mouse were at the same spot, for about this long. */
const AFTER_TOUCH = 600;

export function startPreviews() {
  const label = document.createElement('div');
  label.className = 'preview';
  label.setAttribute('aria-hidden', 'true');
  label.hidden = true;
  document.body.append(label);

  /** @type {HTMLAnchorElement | null} */
  let link = null;
  let timer = 0;
  /** The lowest the mouse has been on this link, so the label moves out from under the cursor and doesn't bob about. */
  let lowest = -Infinity;
  let lastTouch = -Infinity;

  function place() {
    if (!link || label.hidden) return;
    const target = link.getBoundingClientRect();
    // A link that wraps starts at its first line, so line up with whichever part is furthest left.
    const { width, height } = label.getBoundingClientRect();
    const below = Math.max(target.bottom + GAP, lowest + CURSOR_HEIGHT);
    const fits = below + height <= innerHeight - EDGE;
    label.style.left = `${Math.max(EDGE, Math.min(target.left, document.documentElement.clientWidth - width - EDGE))}px`;
    label.style.top = `${fits ? below : target.top - GAP - height}px`;
  }
  function hide() {
    clearTimeout(timer);
    link = null;
    lowest = -Infinity;
    label.hidden = true;
  }
  /** @param {HTMLAnchorElement} next */
  function show(next) {
    hide();
    link = next;
    timer = window.setTimeout(() => {
      label.textContent = document.getElementById(next.getAttribute('aria-describedby') ?? '')?.textContent ?? '';
      label.hidden = false;
      place();
    }, DELAY);
  }

  for (const each of /** @type {NodeListOf<HTMLAnchorElement>} */ (document.querySelectorAll('a[aria-describedby]'))) {
    // A finger is about to follow the link, so it gets no label.
    each.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'touch' || performance.now() - lastTouch < AFTER_TOUCH) return;
      show(each);
      lowest = event.clientY;
    });
    each.addEventListener('pointermove', (event) => {
      if (link !== each || event.pointerType === 'touch' || event.clientY <= lowest) return;
      lowest = event.clientY;
      place();
    });
    each.addEventListener('pointerleave', () => { if (link === each) hide(); });
    each.addEventListener('focus', () => { if (each.matches(':focus-visible')) show(each); });
    each.addEventListener('blur', () => { if (link === each) hide(); });
    each.addEventListener('click', hide);
  }
  for (const type of /** @type {const} */ (['pointerdown', 'pointerup'])) {
    document.addEventListener(type, (event) => { if (event.pointerType === 'touch') lastTouch = performance.now(); }, true);
  }
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hide(); });
  addEventListener('scroll', place, { passive: true });
  addEventListener('resize', place);
}
