/** The side panel for one cluster, artist or song. */
import { count, listeningTime, month, songLength, story } from '../data/history.js';
import { matches, playsIn } from '../data/lenses.js';
import { $, el, row } from './dom.js';
import { yearBars } from './yearBars.js';

const LONGEST = 150;

const guestNames = (song) => song.guests.map((g) => g.name).join(', ');

export function renderDetail(node, { lens, select }) {
  const chip = (other) => el('button', { type: 'button', class: 'chip', style: `--tint:${other.color}`, onclick: () => select(other) }, other.name);
  const byPlays = (a, b) => playsIn(b, lens) - playsIn(a, lens);
  const plays = (n) => playsIn(n, lens).toLocaleString('en');

  const list = (title, nodes, describe) => {
    const shown = nodes.filter((n) => matches(n, lens)).sort(byPlays);
    if (!shown.length) { return null; }
    return el('section', {}, el('h3', {}, `${title} (${shown.length.toLocaleString('en')})`),
      el('ol', { class: 'rows' }, ...shown.slice(0, LONGEST).map((n) => row({ node: n, sub: describe(n), value: plays(n) }, select))));
  };
  const facts = () => el('dl', { class: 'facts' }, ...[
    ['Plays', node.plays.toLocaleString('en')],
    ['Time', listeningTime(node.minutes)],
    ['First', month(node.first)],
    ['Last', month(node.last)]
  ].map(([term, value]) => el('div', {}, el('dt', {}, term), el('dd', {}, value))));
  const spotify = () => el('a', {
    class: 'btn', target: '_blank', rel: 'noopener noreferrer',
    href: node.spotifyId ? `https://open.spotify.com/${node.type === 'song' ? 'track' : 'artist'}/${node.spotifyId}` : `https://open.spotify.com/search/${encodeURIComponent(node.name)}`
  }, node.spotifyId ? 'Open in Spotify' : 'Search on Spotify');

  const views = {
    cluster: () => [
      el('h2', {}, node.name),
      el('p', { class: 'lead' }, `${node.holds}.`),
      el('p', { class: 'note' }, `${count(node.plays, 'play')}, ${listeningTime(node.minutes)}, ${count(node.artists.length, 'artist')}, ${count(node.songs.length, 'song')}.`),
      yearBars(node.years),
      list('Artists', node.artists, (a) => a.songs.slice(0, 2).map((s) => s.name).join(', ')),
      list('Songs', node.songs, (s) => s.artist.name)
    ],
    artist: () => [
      el('h2', {}, node.name),
      el('p', {}, chip(node.cluster)),
      el('p', { class: 'lead' }, story(node)),
      ...(node.plays ? [facts(), yearBars(node.years)] : []),
      list('Songs', node.songs, guestNames),
      list('Guest on', node.guestOn, (s) => s.artist.name),
      node.collaborators.size ? el('section', {}, el('h3', {}, 'Worked with'), el('div', { class: 'chips' }, ...[...node.collaborators].sort((a, b) => b.plays - a.plays).map(chip))) : null,
      spotify()
    ],
    song: () => [
      el('h2', {}, node.name),
      el('div', { class: 'chips' }, ...[node.artist, ...node.guests].map(chip)),
      el('p', { class: 'lead' }, story(node)),
      ...(node.plays ? [facts(), yearBars(node.years)] : []),
      node.seconds ? el('p', { class: 'note' }, `${songLength(node.seconds)} long, in ${node.cluster.name}.`) : null,
      spotify()
    ]
  };

  const body = $('detail-body');
  body.style.setProperty('--tint', node.color);
  body.replaceChildren(...views[node.type]().filter(Boolean));
  $('detail').scrollTop = 0;
}
