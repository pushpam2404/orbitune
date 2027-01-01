/** Shows either the lists or one node's details, and on phones slides the whole panel as a sheet. */
import { animate } from 'motion';
import { $, isNarrow, reducedMotion } from './dom.js';

const DRAG = 24;

export function createPanel({ onBack, onSheet }) {
  const panel = $('panel');
  const handle = $('sheet-handle');
  let dragFrom = null;

  function setSheet(open) {
    panel.classList.toggle('is-open', open);
    handle.setAttribute('aria-expanded', String(open));
    handle.setAttribute('aria-label', open ? 'Close the list' : 'Open the list');
    onSheet();
  }

  handle.addEventListener('click', () => setSheet(!panel.classList.contains('is-open')));
  panel.addEventListener('pointerdown', (e) => { dragFrom = isNarrow() && e.clientY - panel.getBoundingClientRect().top < 70 ? e.clientY : null; });
  panel.addEventListener('pointerup', (e) => {
    if (dragFrom === null) { return; }
    const moved = e.clientY - dragFrom;
    if (Math.abs(moved) > DRAG) { setSheet(moved < 0); }
  });
  $('back').addEventListener('click', onBack);

  return {
    setSheet,
    show(details) {
      const [going, coming] = details ? [$('browse'), $('detail')] : [$('detail'), $('browse')];
      if (details) { setSheet(true); }
      if (!coming.hidden) { return; }
      going.hidden = true;
      coming.hidden = false;
      if (!reducedMotion()) { animate(coming, { opacity: [0, 1], x: [details ? 16 : -16, 0] }, { type: 'spring', visualDuration: 0.3, bounce: 0 }); }
    }
  };
}
