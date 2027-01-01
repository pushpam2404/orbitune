import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { matches } from '../src/data/lenses.js';
import { unpackUniverse } from '../src/data/universe.js';

const { clusters, artists, songs, byId, nodes, totals } = unpackUniverse(JSON.parse(readFileSync('public/universe.json', 'utf8')));

const sumPlays = (list) => list.reduce((n, x) => n + x.plays, 0);

function assertApart(list, at) {
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
    const gap = Math.hypot(at(a).x - at(b).x, at(a).z - at(b).z) - a.reach - b.reach;
    assert(gap >= 0, `${a.name} / ${b.name}`);
  }));
}

test('every artist sits in one cluster that lists them back', () => {
  assert.equal(clusters.reduce((n, c) => n + c.artists.length, 0), artists.length);
  artists.forEach((a) => assert(a.cluster.artists.includes(a), a.name));
});

test('every song orbits an artist, and ids are unique', () => {
  songs.forEach((s) => assert(s.orbit && s.artist.songs.includes(s), s.name));
  assert.equal(byId.size, nodes.length);
});

test('no artists overlap, moons included, and no clusters do', () => {
  assertApart(clusters, (c) => c.home);
  clusters.forEach((c) => assertApart(c.artists, (a) => a.offset));
});

test('a year lens shows exactly the artists played that year', () => {
  totals.years.forEach((_, i) => artists.forEach((a) => assert.equal(matches(a, String(2020 + i)), a.years[i] > 0)));
});

test('the headline, the clusters and the songs all count the same plays', () => {
  assert.equal(sumPlays(clusters), totals.plays);
  assert.equal(sumPlays(songs), totals.plays);
  assert.equal(totals.years.reduce((a, b) => a + b), totals.plays);
});
