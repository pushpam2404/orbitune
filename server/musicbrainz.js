/**
 * MusicBrainz lookups: country, area and community tags.
 *   - by Spotify artist URL, for artists with a Spotify id (two requests per 100 artists)
 *   - by name, for everyone else, many names per request; names that several artists
 *     share are settled by one of the listener's own songs
 * MusicBrainz allows ~1 request/second per client, so every request waits for a slot.
 */

import { setTimeout as sleep } from 'node:timers/promises';
import { usefulTags } from './tagFilter.js';

const MB_BASE = 'https://musicbrainz.org/ws/2';
const USER_AGENT = 'Orbitune/1.0 ( https://orbitune-music.vercel.app )';
const TIMEOUT_MS = 30_000;
// MusicBrainz accepts up to 100 URL resources per lookup.
const CHUNK_SIZE = 100;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const cache = new Map();

const MIN_INTERVAL_MS = 1100;
let nextSlot = 0;

async function waitForSlot() {
  const now = Date.now();
  const slot = Math.max(now, nextSlot);
  nextSlot = slot + MIN_INTERVAL_MS;
  await sleep(slot - now);
}

async function mbGet(path, params, signal, attempt = 0) {
  await waitForSlot();
  const url = `${MB_BASE}${path}?${params}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal });
  // 503 is MusicBrainz's rate limiter; back off and retry.
  if (res.status === 503 && attempt < 2) {
    await sleep(1500 * (attempt + 1));
    return mbGet(path, params, signal, attempt + 1);
  }
  if (!res.ok) { throw new Error(`MusicBrainz HTTP ${res.status}`); }
  return res.json();
}

function toMeta(artist) {
  let country;
  try {
    country = artist.country ? regionNames.of(artist.country) : null;
  } catch {
    country = null;
  }
  return { country, area: artist.area?.name || null, tags: usefulTags(artist.tags, artist.name, { max: 8 }) };
}

async function queryMusicBrainz(spotifyIds, signal) {
  // 1. Spotify URL → MusicBrainz artist id.
  const urlParams = new URLSearchParams({ fmt: 'json', inc: 'artist-rels' });
  spotifyIds.forEach(id => urlParams.append('resource', `https://open.spotify.com/artist/${id}`));
  const urlRes = await mbGet('/url', urlParams, signal);
  const urls = urlRes.urls || (urlRes.resource ? [urlRes] : []);

  const mbidToSpotify = new Map();
  urls.forEach(u => {
    const spotifyId = u.resource.split('/artist/')[1];
    const artist = (u.relations || []).find(r => r.artist)?.artist;
    if (spotifyId && artist) { mbidToSpotify.set(artist.id, spotifyId); }
  });
  if (mbidToSpotify.size === 0) { return new Map(); }

  // 2. Country, area and tags for all matched artists in one search.
  const query = [...mbidToSpotify.keys()].map(id => `arid:${id}`).join(' OR ');
  const search = await mbGet('/artist', new URLSearchParams({ query, fmt: 'json', limit: '100' }), signal);

  const out = new Map();
  (search.artists || []).forEach(a => {
    const spotifyId = mbidToSpotify.get(a.id);
    if (!spotifyId) { return; }
    out.set(spotifyId, toMeta(a));
  });
  return out;
}

/**
 * Returns { metaById: Map<spotifyId, { country, area, tags }>, error?: string }. Never throws.
 */
export async function fetchMusicBrainzArtistMeta(spotifyIds) {
  const metaById = new Map();
  const now = Date.now();
  const missing = [];
  spotifyIds.forEach(id => {
    const hit = cache.get(id);
    if (hit && now - hit.fetchedAt < CACHE_TTL_MS) {
      if (hit.meta) { metaById.set(id, hit.meta); }
    } else {
      missing.push(id);
    }
  });
  if (missing.length === 0) { return { metaById }; }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const found = new Map();
    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const part = await queryMusicBrainz(missing.slice(i, i + CHUNK_SIZE), controller.signal);
      part.forEach((v, k) => found.set(k, v));
    }
    missing.forEach(id => {
      const meta = found.get(id) || null;
      cache.set(id, { meta, fetchedAt: now });
      if (meta) { metaById.set(id, meta); }
    });
    return { metaById };
  } catch (error) {
    return { metaById, error: error.name === 'AbortError' ? 'MusicBrainz timed out' : error.message };
  } finally {
    clearTimeout(timer);
  }
}

// Common one-word names crowd each other out of the 100 results, so fewer go in one request.
const ONE_WORD_GROUP = 5;
const NAME_GROUP = 20;
const SONG_GROUP = 10;
const RESULT_LIMIT = 100;
// How far ahead of its namesakes an artist must score to be taken without checking a song.
const CLEAR_LEAD = 15;
const CLEAR_SCORE = 80;
const REQUEST_ROOM_MS = 2500;
// Artists the community has tagged this much are well known enough that the name alone settles it.
const WELL_TAGGED = 5;

const NOT_FOUND = { country: null, area: null, tags: [], verified: false };
const nameCache = new Map();

export const squashName = (s) => String(s || '').toLowerCase().normalize('NFKD').replaceAll(/[^\p{L}\p{N}]/gu, '');
/** "Song (feat. X) - Remastered 2011" → "Song" */
export const cleanTrackName = (t) => t.replaceAll(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, '').trim() || t;
const quoteLucene = (s) => `"${String(s).replaceAll(/["\\]/g, ' ').trim()}"`;

const isOneWord = (name) => !/\s/.test(name.trim());

const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const search = (entity, query) =>
  mbGet(`/${entity}`, new URLSearchParams({ query, fmt: 'json', limit: String(RESULT_LIMIT) }), AbortSignal.timeout(12_000));

/**
 * The artist a name clearly refers to, null when MusicBrainz has nobody by that name, or
 * undefined when it could be one of several and a song has to decide.
 */
export function pickByName(name, results, total) {
  const want = squashName(name);
  const [top, second] = results.filter(a => squashName(a.name) === want).sort((x, y) => y.score - x.score);
  const truncated = total > results.length;
  if (!top) { return truncated ? undefined : null; }
  if (second) { return top.score - second.score >= CLEAR_LEAD ? top : undefined; }
  const couldHideNamesakes = truncated && isOneWord(name);
  return couldHideNamesakes && top.score < CLEAR_SCORE ? undefined : top;
}

/** Which MusicBrainz artist recorded the song: Map<our id, MusicBrainz id>. */
async function matchBySong(artists) {
  const { recordings = [] } = await search('recording', artists
    .map(a => `(recording:${quoteLucene(cleanTrackName(a.track))} AND artist:${quoteLucene(a.name)})`).join(' OR '));
  const credits = recordings.flatMap(r => r['artist-credit'] || []);
  const mbidById = new Map();
  artists.forEach(a => {
    const want = squashName(a.name);
    const credit = credits.find(c => c.artist?.id && (squashName(c.artist.name) === want || squashName(c.name) === want));
    if (credit) { mbidById.set(a.id, credit.artist.id); }
  });
  return mbidById;
}

/**
 * Finds artists by name, checking doubtful names against a song.
 * @param {Array<{id, name, track?}>} artists  most important first
 * @returns {Promise<{ metaById: Map<id, { country, area, tags, verified }>, error?: string }>} never throws.
 *   Artists missing from metaById were not finished (out of time or throttled) and should be retried.
 */
export async function searchMusicBrainzByName(artists, budgetMs) {
  const deadline = Date.now() + budgetMs;
  const outOfTime = () => Date.now() + REQUEST_ROOM_MS > deadline;
  const metaById = new Map();
  const finish = (id, meta) => {
    nameCache.set(id, { meta, fetchedAt: Date.now() });
    metaById.set(id, meta);
  };

  const queue = artists.filter(a => {
    const hit = nameCache.get(a.id);
    const fresh = hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS;
    if (fresh) { metaById.set(a.id, hit.meta); }
    return !fresh;
  });
  const groups = [
    ...chunk(queue.filter(a => !isOneWord(a.name)), NAME_GROUP),
    ...chunk(queue.filter(a => isOneWord(a.name)), ONE_WORD_GROUP)
  ];

  const doubtful = [];
  const settleBySong = async () => {
    const group = doubtful.splice(0, SONG_GROUP);
    const mbidById = await matchBySong(group);
    const found = mbidById.size
      ? await search('artist', [...new Set(mbidById.values())].map(id => `arid:${id}`).join(' OR '))
      : { artists: [] };
    const artistByMbid = new Map(found.artists.map(a => [a.id, a]));
    group.forEach(a => {
      const match = artistByMbid.get(mbidById.get(a.id));
      finish(a.id, match ? { ...toMeta(match), verified: true } : NOT_FOUND);
    });
  };

  try {
    for (const group of groups) {
      if (outOfTime()) { break; }
      const { artists: results = [], count = 0 } = await search('artist', group.map(a => `artist:${quoteLucene(a.name)}`).join(' OR '));
      group.forEach(a => {
        const match = pickByName(a.name, results, count);
        if (match) { finish(a.id, { ...toMeta(match), verified: (match.tags || []).length >= WELL_TAGGED }); }
        else if (match === undefined && a.track) { doubtful.push(a); }
        else { finish(a.id, NOT_FOUND); }
      });
      if (doubtful.length >= SONG_GROUP && !outOfTime()) { await settleBySong(); }
    }
    while (doubtful.length && !outOfTime()) { await settleBySong(); }
    return { metaById };
  } catch (error) {
    return { metaById, error: `MusicBrainz name search failed (${error.message})` };
  }
}
