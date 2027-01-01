/** Unpacks public/universe.json (written by scripts/build-universe.mjs) into linked nodes. */
import { Vector3 } from 'three';
import { moonOrbits } from './moons.js';
import { moonRadius, planetRadius } from './size.js';

export const FIRST_YEAR = 2020;

const readHistory = ([plays, minutes, first, last, years, tags, peakEra]) => ({ plays, minutes, first, last, years, tags, peakEra });

const byPlays = (a, b) => b.plays - a.plays;

export function unpackUniverse({ totals, clusters: clusterRows, artists: artistRows, songs: songRows }) {
  const clusters = clusterRows.map(([id, name, color, holds, radius, reach, x, y, z]) => ({
    type: 'cluster', id, name, color, holds, radius, reach, home: new Vector3(x, y, z), artists: [], songs: [], plays: 0, minutes: 0, years: totals.years.map(() => 0)
  }));

  const artists = artistRows.map(([id, name, cluster, spotifyId, spot, ...history], rank) => {
    const sun = clusters[cluster];
    const artist = {
      type: 'artist', id, name, rank, spotifyId, cluster: sun, color: sun.color, offset: new Vector3(...spot), songs: [], guestOn: [], collaborators: new Set(), ...readHistory(history)
    };
    artist.radius = planetRadius(artist.plays);
    sun.artists.push(artist);
    sun.plays += artist.plays;
    sun.minutes += artist.minutes;
    artist.years.forEach((n, i) => { sun.years[i] += n; });
    return artist;
  });

  const songs = songRows.map(([spotifyId, name, artistIndex, guestIndexes, seconds, ...history]) => {
    const artist = artists[artistIndex];
    const guests = guestIndexes.map((i) => artists[i]);
    const song = { type: 'song', id: spotifyId, spotifyId, name, artist, guests, seconds, cluster: artist.cluster, color: artist.color, ...readHistory(history) };
    song.radius = moonRadius(song.plays);
    artist.songs.push(song);
    artist.cluster.songs.push(song);
    guests.forEach((guest) => guest.guestOn.push(song));
    const everyone = [artist, ...guests];
    everyone.forEach((a) => everyone.forEach((b) => { if (a !== b) { a.collaborators.add(b); } }));
    return song;
  });

  artists.forEach((artist) => {
    const orbits = moonOrbits(artist.radius, artist.songs.length);
    artist.songs.forEach((song, i) => { song.orbit = orbits[i]; });
    artist.reach = orbits.at(-1)?.radius ?? artist.radius;
  });
  clusters.forEach((cluster) => cluster.songs.sort(byPlays));

  const nodes = [...clusters, ...artists, ...songs];
  const edge = Math.max(...clusters.map((c) => c.home.length() + c.reach));
  return { totals, clusters, artists, songs, nodes, edge, byId: new Map(nodes.map((n) => [n.id, n])) };
}
