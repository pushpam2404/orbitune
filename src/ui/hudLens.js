/**
 * Time & Memory Lens bar: the lens pills, the active-lens banner and the year-by-year replay.
 * `onApplied` runs after each lens change so the side-panel lists can redraw.
 */
import { availableLenses, lensDescription } from '../config/lenses.js';
import { attachPressFeedback } from './motionFx.js';

const REPLAY_STEP_MS = 2400;

const $ = (id) => document.getElementById(id);

const createLensPill = ({ id, label }) => {
  const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'lens-pill', textContent: label });
  btn.dataset.lens = id;
  attachPressFeedback(btn);
  return btn;
};

export function createLensBar(state, cb, { onApplied }) {
  let replayTimer = null;

  function initLensBar() {
    const bar = $('lens-bar');
    bar.addEventListener('click', (e) => {
      if (e.target.closest?.('[data-replay]')) { return toggleReplay(); }
      const btn = e.target.closest?.('.lens-pill');
      if (!btn) { return; }
      if (replayTimer) { stopReplay({ resetLens: false }); }
      setLens(btn.dataset.lens || 'all');
    });
  }

  function setLens(lens) {
    state.activeLens = lens || 'all';
    document.querySelectorAll('#lens-bar .lens-pill').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.lens === state.activeLens);
    });

    const banner = $('active-lens-banner');
    const desc = lensDescription(state.activeLens);
    if (desc) {
      banner.replaceChildren();
      const span = document.createElement('span');
      span.textContent = `Showing ${desc}`;
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.textContent = 'Reset';
      clearBtn.addEventListener('click', () => setLens('all'));
      banner.append(span, clearBtn);
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }

    onApplied();
    cb.onLensChange?.(state.activeLens);
  }

  /** Shows only the lenses that match something in this universe; hides the bar if none do. */
  function renderLensBar(enabled = true) {
    const lenses = enabled ? availableLenses(state.nodes) : [];
    const scroll = $('lens-bar').querySelector('.lens-scroll');
    const firstEra = lenses.findIndex(l => l.id.startsWith('era_') || l.id.startsWith('early_'));
    const pills = [createLensPill({ id: 'all', label: 'All time' }), ...lenses.map(createLensPill)];
    if (firstEra > 0) {
      const divider = Object.assign(document.createElement('span'), { className: 'lens-divider' });
      divider.setAttribute('aria-hidden', 'true');
      pills.splice(firstEra + 1, 0, divider);
    }
    const years = Object.keys(state.rawDataset?.historyMeta?.years || {});
    if (enabled && years.length > 1) {
      const replay = Object.assign(document.createElement('button'), { type: 'button', className: 'lens-pill lens-replay', textContent: replayTimer ? '■ Stop' : '▶ Replay years' });
      replay.dataset.replay = '';
      pills.unshift(replay); // first, so it never scrolls out of view behind the panel
    }
    scroll.replaceChildren(...pills);
    $('lens-bar').hidden = !lenses.length;
    if (state.activeLens !== 'all' && !lenses.some(l => l.id === state.activeLens)) { state.activeLens = 'all'; }
    scroll.querySelectorAll('.lens-pill').forEach(btn => btn.classList.toggle('is-active', btn.dataset.lens === state.activeLens));
  }

  /* ---------- Time-lapse: replay the history one year at a time ---------- */

  function toggleReplay() {
    if (replayTimer) { return stopReplay(); }
    const years = Object.keys(state.rawDataset?.historyMeta?.years || {}).sort();
    let i = 0;
    const next = () => {
      if (i === years.length) { return stopReplay(); }
      setLens(`year_${years[i]}`);
      cb.onReplayYear?.(years[i]);
      i++;
      replayTimer = setTimeout(next, REPLAY_STEP_MS);
    };
    replayTimer = -1; // set before the first step so the button reads "Stop"
    next();
    syncReplayButton();
  }

  function stopReplay({ resetLens = true } = {}) {
    clearTimeout(replayTimer);
    replayTimer = null;
    cb.onReplayYear?.(null);
    if (resetLens) { setLens('all'); }
    syncReplayButton();
  }

  function syncReplayButton() {
    const btn = document.querySelector('#lens-bar [data-replay]');
    if (btn) { btn.textContent = replayTimer ? '■ Stop' : '▶ Replay years'; }
  }

  initLensBar();
  return {
    setLens,
    renderLensBar,
    stopReplay,
    isReplaying: () => Boolean(replayTimer)
  };
}
