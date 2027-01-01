/** The View popover: which layers are drawn, and three sliders the browser remembers. */
import { $, reducedMotion } from './dom.js';

export function createView({ layers, onLayers, onSlider }) {
  const panel = $('view');
  const button = $('view-button');
  const toggle = (open) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => toggle(panel.hidden));
  document.addEventListener('pointerdown', (e) => { if (!panel.contains(e.target) && e.target !== button) { toggle(false); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { toggle(false); } });

  const boxes = [...panel.querySelectorAll('[data-layer]')];
  boxes.forEach((box) => box.addEventListener('change', () => {
    layers[box.dataset.layer] = box.checked;
    onLayers();
  }));

  panel.querySelectorAll('[data-slider]').forEach((input) => {
    const key = `orbitune-${input.dataset.slider}`;
    const saved = localStorage.getItem(key);
    if (saved !== null) { input.value = saved; }
    else if (input.dataset.slider === 'motion' && reducedMotion()) { input.value = '0'; }
    input.addEventListener('input', () => {
      localStorage.setItem(key, input.value);
      onSlider(input.dataset.slider, Number(input.value));
    });
    onSlider(input.dataset.slider, Number(input.value));
  });

  return {
    /** Turns a layer back on, for picking something that is switched off. */
    reveal(layer) {
      layers[layer] = true;
      boxes.find((b) => b.dataset.layer === layer).checked = true;
    }
  };
}
