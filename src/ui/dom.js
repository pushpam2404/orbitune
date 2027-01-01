export const $ = (id) => document.getElementById(id);

/** el('button', { class: 'row', onclick }, 'text', childNode) */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props).forEach(([key, value]) => {
    if (key.startsWith('on')) { node.addEventListener(key.slice(2), value); }
    else { node.setAttribute(key, value); }
  });
  node.append(...children.filter((c) => c !== null));
  return node;
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isNarrow = () => window.matchMedia('(max-width: 900px)').matches; // same width as in src/styles

/** A clickable line: colour dot, name, small text under it, number on the right. */
export function row({ node, name = node.name, sub = '', value = '' }, onSelect) {
  return el('li', {}, el('button', { type: 'button', class: 'row', style: `--tint:${node.color}`, onclick: () => onSelect(node) },
    el('span', { class: 'row-main' }, el('span', { class: 'row-name' }, name), sub ? el('span', { class: 'row-sub' }, sub) : null),
    el('span', { class: 'row-value' }, value)));
}
