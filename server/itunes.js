/**
 * iTunes Search: one broad genre per artist, for those Wikidata and MusicBrainz have no
 * genres for. No key needed, but Apple allows only ~20 requests/minute and each artist
 * takes one, so this is the last resort. Searching with the listener's own song keeps
 * same-name artists apart.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { cleanTrackName, squashName } from './musicbrainz.js';

const API = 'https://itunes.apple.com/search';
const MIN_INTERVAL_MS = 3000;
const TIMEOUT_MS = 6000;
// Store shelves that say nothing about how an artist sounds.
const NOT_A_GENRE = new Set(['Worldwide', 'World', 'Music', 'Soundtrack']);
// Store labels the genre catalogue (Wikidata + MusicBrainz) knows by another name.
const CATALOGUE_NAME = { Bollywood: 'filmi', 'Singer/Songwriter': 'singer songwriter' };

let nextSlot = 0;

const creditedNames = (credit) =>
  [credit, ...credit.split(/\s*,\s*|\s+(?:&|x|feat\.?|ft\.?|with)\s+/i)].map(squashName);

/** The genre most of the artist's songs are filed under; their own songs count double. */
export function pickGenre(name, songs) {
  const want = squashName(name);
  const votes = new Map();
  songs.forEach(song => {
    if (!want || !creditedNames(song.artistName || '').includes(want)) { return; }
    const genre = song.primaryGenreName;
    if (!genre || NOT_A_GENRE.has(genre)) { return; }
    votes.set(genre, (votes.get(genre) || 0) + (squashName(song.artistName) === want ? 2 : 1));
  });
  const [winner] = [...votes].sort((x, y) => y[1] - x[1]);
  return winner ? (CATALOGUE_NAME[winner[0]] || winner[0]).split('/') : [];
}

/**
 * @param {Array<{id, name, track?}>} artists
 * @returns {Promise<{ tagsById: Map<id, string[]>, error?: string }>} never throws.
 *   Artists missing from tagsById were not finished and should be retried.
 */
export async function fetchItunesGenres(artists, budgetMs) {
  const deadline = Date.now() + budgetMs;
  const tagsById = new Map();
  try {
    for (const a of artists) {
      const slot = Math.max(Date.now(), nextSlot);
      if (slot > deadline) { break; }
      nextSlot = slot + MIN_INTERVAL_MS;
      await sleep(Math.max(0, slot - Date.now()));
      const term = a.track ? `${a.name} ${cleanTrackName(a.track)}` : a.name;
      const res = await fetch(`${API}?${new URLSearchParams({ term, entity: 'song', limit: '10' })}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) { throw new Error(`HTTP ${res.status}`); }
      tagsById.set(a.id, pickGenre(a.name, (await res.json()).results));
    }
    return { tagsById };
  } catch (error) {
    return { tagsById, error: `iTunes lookup failed (${error.message})` };
  }
}
