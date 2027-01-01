/**
 * Turns the private listening snapshot plus the hand-sorted clusters in data/ into the one
 * file the site loads: public/universe.json.
 *
 * To move an artist: edit their line in data/artists.csv, then `npm run build:universe`.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { systemRadius } from '../src/data/moons.js';
import { planetRadius } from '../src/data/size.js';
import { noise, packAroundSun, placeClusters } from './layout.mjs';

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { dataset } = json('private/snapshot.json');
const clusters = json('data/clusters.json');
const sameArtist = json('data/same-artist.json');
const hidden = new Set(existsSync('private/hidden.json') ? json('private/hidden.json') : []);

const FIRST_YEAR = 2020;
const YEARS = 7;
const TAGS = ['past_fav', 'dormant', 'current_rotation', 'all_time_staple'];

const parseCsvLine = (line) => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2]).replaceAll('""', '"'));
const clusterOf = new Map(readFileSync('data/artists.csv', 'utf8').trim().split('\n').slice(1).map(parseCsvLine));
const clusterIndex = new Map(clusters.map((c, i) => [c.id, i]));

const emptyHistory = () => ({ plays: 0, minutes: 0, first: '', last: '', years: Array.from({ length: YEARS }, () => 0), eras: {}, tags: 0, tagWeight: -1 });

function addHistory(into, h) {
  if (!h) { return; }
  into.plays += h.plays;
  into.minutes += h.minutes;
  if (!into.first || h.firstPlayed < into.first) { into.first = h.firstPlayed; }
  if (h.lastPlayed > into.last) { into.last = h.lastPlayed; }
  Object.entries(h.byYear).forEach(([y, n]) => { into.years[y - FIRST_YEAR] += n; });
  Object.entries(h.byEra).forEach(([era, n]) => { into.eras[era] = (into.eras[era] || 0) + n; });
  if (h.plays > into.tagWeight) {
    into.tagWeight = h.plays;
    into.tags = TAGS.reduce((bits, tag, i) => bits | (h.tags.includes(tag) ? 1 << i : 0), 0);
  }
}

const peakEra = (eras) => Object.entries(eras).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
const historyRow = (h) => [h.plays, h.minutes, h.first, h.last, h.years, h.tags, peakEra(h.eras)];

const slugs = new Set();
function slugify(name, id) {
  const base = name.normalize('NFKD').toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '') || `artist-${id}`;
  let slug = base;
  for (let n = 2; slugs.has(slug); n++) { slug = `${base}-${n}`; }
  slugs.add(slug);
  return slug;
}
clusters.forEach((c) => slugs.add(c.id));

// Artists, with duplicate spellings folded together.
const byName = new Map();
const artistBySnapshotId = new Map();
for (const a of dataset.artists) {
  const name = sameArtist[a.name] || a.name;
  if (hidden.has(name)) { continue; }
  if (!byName.has(name)) { byName.set(name, { name, spotifyId: '', history: emptyHistory(), songs: [] }); }
  const artist = byName.get(name);
  artist.spotifyId ||= a.spotifyUrl.match(/\/artist\/(\w{22})$/)?.[1] || '';
  addHistory(artist.history, a.history);
  artistBySnapshotId.set(a.id, artist);
}

// Songs, folding copies that became the same song once their artists merged.
const songs = new Map();
for (const t of dataset.tracks) {
  const artist = artistBySnapshotId.get(t.artistId);
  if (!artist) { continue; }
  const key = `${artist.name}|${t.name.toLowerCase()}`;
  if (!songs.has(key)) {
    const name = t.name.replace(/\(From "([^")]*)\)$/, '(From "$1")'); // the export drops some closing quotes
    const song = { name, artist, spotifyId: t.spotifyUrl.split('/').pop(), duration: Math.round((t.durationMs || 0) / 1000), feats: new Set(), history: emptyHistory() };
    songs.set(key, song);
    artist.songs.push(song);
  }
  const song = songs.get(key);
  addHistory(song.history, t.history);
  [t.featArtistId, ...(t.featArtistIds || [])].forEach((id) => {
    const guest = artistBySnapshotId.get(id);
    if (guest && guest !== artist) { song.feats.add(guest); }
  });
}

// Every artist needs exactly one known cluster, and every line in the CSV must be used.
for (const name of byName.keys()) { assert(clusterIndex.has(clusterOf.get(name)), `No cluster for "${name}" in data/artists.csv`); }
for (const name of clusterOf.keys()) { assert(byName.has(name) || hidden.has(name), `data/artists.csv lists "${name}", who is not in the history`); }

const sumPlays = (list) => list.reduce((sum, x) => sum + x.history.plays, 0);
for (const a of byName.values()) { assert.equal(a.history.plays, sumPlays(a.songs), `${a.name}'s songs don't add up to their plays`); }

const artists = [...byName.values()].sort((a, b) => b.history.plays - a.history.plays || a.name.localeCompare(b.name));
artists.forEach((a) => {
  a.cluster = clusterIndex.get(clusterOf.get(a.name));
  a.songs.sort((x, y) => y.history.plays - x.history.plays);
  a.radius = planetRadius(a.history.plays);
});
artists.forEach((a, i) => { a.index = i; a.slug = slugify(a.name, i); });

const clusterPlays = clusters.map((_, i) => sumPlays(artists.filter((a) => a.cluster === i)));
const mostPlayed = Math.max(...clusterPlays);
const packed = clusters.map((_, i) => {
  const members = artists.filter((a) => a.cluster === i);
  const sun = 4 + 5 * Math.sqrt(clusterPlays[i] / mostPlayed);
  return { members, sun, ...packAroundSun(members.map((a) => systemRadius(a.radius, a.songs.length)), sun) };
});
const centres = placeClusters(packed.map((p, i) => ({ radius: p.radius, weight: clusterPlays[i] / mostPlayed })));

const round = (n) => Math.round(n * 100) / 100;
// Thicker in the middle, like a galaxy. Height never causes an overlap: the plane is already clear.
packed.forEach(({ members, spots, radius }) => {
  members.forEach((a, k) => {
    const { x, z } = spots[k];
    const bulge = radius * 0.2 * (1 - Math.hypot(x, z) / radius) + 1.5;
    a.spot = [x, (noise(a.index) * 2 - 1) * bulge, z].map(round);
  });
});
const height = (i) => round((noise(i + 5) * 2 - 1) * 9);

const meta = dataset.historyMeta;
writeFileSync('public/universe.json', JSON.stringify({
  totals: { plays: sumPlays(artists), hours: Math.round(meta.totalHours), first: meta.firstDate, last: meta.lastDate, years: artists[0].history.years.map((_, y) => artists.reduce((sum, a) => sum + a.history.years[y], 0)) },
  // id, name, color, holds, sun radius, cluster radius, x, y, z
  clusters: clusters.map((c, i) => [c.id, c.name, c.color, c.holds, round(packed[i].sun), round(packed[i].radius), round(centres[i].x), height(i), round(centres[i].z)]),
  // slug, name, cluster, spotify id, [x, y, z] from the sun, ...history
  artists: artists.map((a) => [a.slug, a.name, a.cluster, a.spotifyId, a.spot, ...historyRow(a.history)]),
  // spotify id, name, artist, guests, seconds, ...history
  songs: artists.flatMap((a) => a.songs.map((s) => [s.spotifyId, s.name, a.index, [...s.feats].map((g) => g.index), s.duration, ...historyRow(s.history)]))
}));

clusters
  .map((c, i) => ({ name: c.name, artists: packed[i].members.length, plays: clusterPlays[i], radius: round(packed[i].radius), top: packed[i].members.slice(0, 5).map((a) => a.name).join(', ') }))
  .sort((a, b) => b.plays - a.plays)
  .forEach((c) => console.info(`${c.name.padEnd(30)}${String(c.artists).padStart(5)} artists ${String(c.plays).padStart(6)} plays  r${c.radius}  ${c.top}`));
console.info(`${artists.length} artists, ${songs.size} songs, ${hidden.size} hidden`);
