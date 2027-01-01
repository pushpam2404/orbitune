/** Search box over every artist, song and cluster. "/" or Ctrl/Cmd+K jumps to it. */
import { $, row } from './dom.js';

const MOST = 12;
const ORDER = { cluster: 0, artist: 1, song: 2 };
const plain = (text) => text.normalize('NFKD').replaceAll(/\p{M}/gu, '').toLowerCase();

export function createSearch(nodes, select) {
  const input = $('search');
  const results = $('results');
  const index = nodes.map((node) => ({ node, text: plain(node.name) }));
  let active = 0;

  const close = () => {
    results.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const choose = (node) => {
    input.value = '';
    close();
    input.blur();
    select(node);
  };
  const mark = (i) => {
    active = i;
    [...results.children].forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
    input.setAttribute('aria-activedescendant', `result-${i}`);
  };

  input.addEventListener('input', () => {
    const query = plain(input.value.trim());
    if (!query) { close(); return; }
    const found = index.filter((e) => e.text.includes(query)).sort((a, b) =>
      Number(b.text.startsWith(query)) - Number(a.text.startsWith(query))
      || ORDER[a.node.type] - ORDER[b.node.type]
      || b.node.plays - a.node.plays).slice(0, MOST);
    results.replaceChildren(...found.map(({ node }, i) => {
      const li = row({ node, sub: node.type === 'song' ? node.artist.name : '', value: node.type }, choose);
      li.id = `result-${i}`;
      li.setAttribute('role', 'option');
      li.firstChild.tabIndex = -1;
      return li;
    }));
    if (!found.length) { results.textContent = 'Never played it.'; }
    results.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (found.length) { mark(0); }
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { close(); input.blur(); return; }
    const total = results.children.length;
    if (results.hidden || !total) { return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); mark((active + 1) % total); }
    if (e.key === 'ArrowUp') { e.preventDefault(); mark((active - 1 + total) % total); }
    if (e.key === 'Enter') { results.children[active].firstChild.click(); }
  });
  results.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus until the click lands
  input.addEventListener('blur', close);
  window.addEventListener('keydown', (e) => {
    const typing = e.target.tagName === 'INPUT';
    if ((e.key === '/' && !typing) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      input.focus();
    }
  });
}
