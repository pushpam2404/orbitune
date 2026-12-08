/**
 * View-settings panel: layer toggles, the history-songs switch and the sliders whose
 * values are remembered in localStorage (`orbitune_<slider id>`).
 */
import { getRaw, setRaw } from '../api/storage.js';
import { springIn } from './motionFx.js';

const $ = (id) => document.getElementById(id);

export function createSettingsPanel(state, cb) {
  const applyInitialSettings = [];

  function initViewPanel() {
    const btn = $('view-toggle-btn');
    const panel = $('view-panel');
    const setOpen = (open) => {
      if (open) {
        panel.hidden = false;
        springIn(panel, { y: 8, scale: 0.95, visualDuration: 0.32 });
      } else {
        panel.hidden = true;
      }
      btn.setAttribute('aria-expanded', String(open));
    };
    btn.addEventListener('click', () => setOpen(panel.hidden));
    document.addEventListener('pointerdown', (e) => {
      if (!panel.hidden && !panel.contains(e.target) && e.target !== btn) { setOpen(false); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { setOpen(false); }
    });

    ['genres', 'artists', 'tracks', 'edges', 'labels'].forEach(layer => {
      $(`toggle-${layer}`).addEventListener('change', (e) => setLayer(layer, e.target.checked));
    });
    $('layers-reset-btn').addEventListener('click', () => ['genres', 'artists', 'tracks'].forEach(l => setLayer(l, true)));

    const histCheckbox = $('toggle-history-songs');
    if (histCheckbox) {
      histCheckbox.checked = !state.spotifyApiOnly && state.layers.historySongs !== false;
      histCheckbox.addEventListener('change', (e) => {
        cb.onToggleHistorySongs?.(e.target.checked);
      });
    }

    const bindSlider = (id, label, format, onChange) => {
      const input = $(id);
      if (!input) { return; }
      const saved = getRaw(`orbitune_${id}`);
      if (saved !== null) { input.value = saved; }
      // Start the orbit slider paused for people who asked their system for less motion.
      if (id === 'orbit-speed-slider' && input.value === input.defaultValue &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        if (getRaw(`orbitune_${id}`) === null) { input.value = '0'; }
      }
      // Only a move of the slider is stored, so the reduced-motion default above never sticks.
      const apply = (event) => {
        const v = Number(input.value);
        const lbl = $(label);
        if (lbl) { lbl.textContent = format(v); }
        onChange(v);
        if (event?.type === 'input') {
          setRaw(`orbitune_${id}`, input.value);
        }
      };
      input.addEventListener('input', apply);
      applyInitialSettings.push(apply);
    };

    bindSlider('orbit-speed-slider', 'orbit-speed-val', v => (v === 0 ? 'paused' : `${v}×`), v => cb.onOrbitSpeed(v));
    bindSlider('cluster-spread-slider', 'cluster-spread-val', v => `${v.toFixed(2).replace(/\.?0+$/, '')}×`, v => cb.onClusterSpread?.(v));
    $('node-scale-slider').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('node-scale-val').textContent = `${v}×`;
      cb.onNodeScale(v);
    });
  }

  function setLayer(layer, on) {
    state.layers[layer] = on;
    $(`toggle-${layer}`).checked = on;
    const { genres, artists, tracks } = state.layers;
    $('layers-hidden-note').hidden = genres || artists || tracks;
    cb.onLayersChange();
  }

  function syncHistoryToggleUI() {
    const histCheckbox = $('toggle-history-songs');
    const includeHistory = !state.spotifyApiOnly && state.layers.historySongs !== false;
    if (histCheckbox) { histCheckbox.checked = includeHistory; }

    const mergedBtn = $('mode-merged-btn');
    const spotifyOnlyBtn = $('mode-spotify-only-btn');
    if (mergedBtn && spotifyOnlyBtn) {
      mergedBtn.classList.toggle('btn-starlight', includeHistory);
      spotifyOnlyBtn.classList.toggle('btn-starlight', !includeHistory);
    }
  }

  function restoreSettings() {
    applyInitialSettings.forEach(apply => apply());
    syncHistoryToggleUI();
  }

  initViewPanel();
  return { setLayer, syncHistoryToggleUI, restoreSettings };
}
