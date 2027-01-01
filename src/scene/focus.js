/** Decides how big and how bright every body is for the current selection, lens and layers. */
import { matches, playsIn } from '../data/lenses.js';
import { planetRadius, moonRadius } from '../data/size.js';

const HIDDEN = [0, 0];
const LIT = [1, 1];
const DIM = [0.85, 0.2];
const ASIDE = [0.35, 0.25];

/** Songs, artists and clusters that belong to the selection. */
function family(selected) {
  if (!selected) { return null; }
  if (selected.type === 'cluster') { return new Set([selected, ...selected.artists, ...selected.songs]); }
  if (selected.type === 'artist') { return new Set([selected, ...selected.songs, ...selected.guestOn, ...selected.collaborators]); }
  return new Set([selected, selected.artist, ...selected.guests]);
}

/** In a year, a body is as big as that year's plays make it. */
function yearScale(node, lens) {
  const size = node.type === 'artist' ? planetRadius : moonRadius;
  return size(playsIn(node, lens)) / node.radius;
}

function look(node, selected, near, lens) {
  const inside = !near || near.has(node);
  if (node.type === 'cluster') {
    const has = !lens || node.artists.some((a) => matches(a, lens));
    if (inside && has) { return LIT; }
    return selected && selected.type !== 'cluster' ? [0.35, 0.4] : [1, 0.28];
  }
  if (node === selected) { return node.type === 'song' ? [2, 1.25] : [1.12, 1.15]; }
  if (!inside) {
    if (node.type === 'song') { return node.artist === selected?.artist ? [1, 0.45] : HIDDEN; }
    if (lens && !matches(node, lens)) { return HIDDEN; }
    if (selected.type === 'cluster') { return DIM; }
    return node.cluster === selected.cluster ? HIDDEN : ASIDE; // nothing stands in front of the one you picked
  }
  if (matches(node, lens)) { return [yearScale(node, lens), 1]; }
  const carriesMatch = node.type === 'artist' && node.songs.some((s) => matches(s, lens));
  return carriesMatch ? [0.7, 0.45] : HIDDEN;
}

export function applyFocus(bodies, nodes, { selected, lens, layers }) {
  const near = family(selected);
  nodes.forEach((node) => {
    const [scale, light] = layers[node.type] ? look(node, selected, near, lens) : HIDDEN;
    bodies.setTarget(node, scale, light);
  });
}
