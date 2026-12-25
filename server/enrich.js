/**
 * Artist metadata lookups shared by /api/universe (a first batch on load) and
 * /api/enrich (the rest, in the background while the page is open).
 *
 * Artists with a Spotify id are matched exactly on Wikidata (genres, country, occupation)
 * and MusicBrainz (country, tags). Anyone still without genres is looked up on MusicBrainz
 * by name, then on iTunes in a separate, slower pass. The browser stores the results and
 * sends them back as `knownMeta`, so nothing needs a database and no artists are hardcoded.
 */
import { normalizeGenre } from '../src/config/genreTaxonomy.js';
import { fetchWikidataArtistMeta } from './genreEnrichment.js';
import { fetchItunesGenres } from './itunes.js';
import { fetchMusicBrainzArtistMeta, searchMusicBrainzByName } from './musicbrainz.js';
import { tagsContradictCountry, isPurePlaceTag, tagToCountry } from './places.js';

// Same cap for fresh and remembered genres, so a cached load clusters identically.
const MAX_GENRES_PER_ARTIST = 16;
// Client-cached metadata is trusted this long; "nothing found" is rechecked sooner.
const KNOWN_META_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const KNOWN_EMPTY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** True when the browser's cached entry can be used as-is. */
export function isFreshMeta(m) {
  if (!m || !Array.isArray(m.g)) { return false; }
  const age = Date.now() - (Number(m.t) || 0);
  return age < (m.g.length ? KNOWN_META_TTL_MS : KNOWN_EMPTY_TTL_MS);
}

const isSpotifyId = (id) => /^[0-9A-Za-z]{22}$/.test(id);

const describesSound = (tags = []) => tags.some(t => !isPurePlaceTag(t));

function splitPlaces(tags, countries) {
  const musical = tags.filter(t => !isPurePlaceTag(t));
  if (countries.length) { return { musical, countries }; }
  const inferred = tags.filter(isPurePlaceTag).map(tagToCountry).find(Boolean);
  return { musical, countries: inferred ? [inferred] : [] };
}

/**
 * Looks up the given artists (in priority order) within budgetMs.
 * @param {Array<{id, name, track?}>} artists
 * @returns {Promise<{ meta: Map<id, {g, c, u?}>, done: Set<id>, gaps: Set<id>, warnings: string[], stats: object }>}
 *   `done` = genres found (safe for the browser to remember); `gaps` = looked up, but no
 *   genres here. Artists in neither ran out of time and should be retried.
 */
export async function enrichArtists(artists, budgetMs) {
  const started = Date.now();
  const spotifyIds = artists.map(a => a.id).filter(isSpotifyId);
  const noMeta = { metaById: new Map() };
  const [wd, mb] = spotifyIds.length
    ? await Promise.all([fetchWikidataArtistMeta(spotifyIds), fetchMusicBrainzArtistMeta(spotifyIds)])
    : [noMeta, noMeta];

  const withoutGenres = artists.filter(a => !describesSound(wd.metaById.get(a.id)?.genres) && !describesSound(mb.metaById.get(a.id)?.tags));
  const byName = await searchMusicBrainzByName(withoutGenres, budgetMs - (Date.now() - started));

  const warnings = [];
  if (wd.error) { warnings.push(`Wikidata lookup failed (${wd.error}).`); }
  if (mb.error) { warnings.push(`MusicBrainz lookup failed (${mb.error}).`); }
  if (byName.error) { warnings.push(byName.error); }

  const meta = new Map();
  const done = new Set();
  const gaps = new Set();
  artists.forEach(a => {
    const w = wd.metaById.get(a.id) || { genres: [], countries: [], occupations: [] };
    const exact = mb.metaById.get(a.id);
    let named = byName.metaById.get(a.id);
    const searched = Boolean(named);
    if (named && !named.verified && tagsContradictCountry(named.tags, w.countries)) { named = undefined; }

    const m = { country: exact?.country || named?.country, area: exact?.area || named?.area };
    const known = [m.country ? [m.country] : [], w.countries, m.area ? [m.area] : []].find(list => list.length) || [];
    const tags = [w.genres, exact?.tags, named?.tags].find(describesSound) || exact?.tags || named?.tags || [];
    const { musical, countries } = splitPlaces(tags, known);

    // Occupations ("playback singer") go along as plain tags; the genre selection in
    // src/etl/genreSignals.js decides from data whether they say anything about sound.
    const entry = { g: [...new Set([...musical, ...w.occupations].map(normalizeGenre))].slice(0, MAX_GENRES_PER_ARTIST), c: countries };
    // u: a little-known artist matched by name alone, so the genres may describe a namesake.
    if (tags.length && tags === named?.tags && !named.verified) { entry.u = 1; }
    meta.set(a.id, entry);
    if (musical.length) { done.add(a.id); }
    else if (searched) { gaps.add(a.id); }
  });

  return { meta, done, gaps, warnings, stats: { asked: artists.length, found: done.size, gaps: gaps.size } };
}

/** Second pass, for the `gaps` of enrichArtists. Same result shape; every finished artist is `done`. */
export async function enrichFromItunes(artists, budgetMs) {
  const { tagsById, error } = await fetchItunesGenres(artists, budgetMs);
  // Always u: a store label is often wrong, so what the artist is played with may overrule it.
  const meta = new Map([...tagsById].map(([id, tags]) => [id, { g: tags.map(normalizeGenre), c: [], u: 1 }]));
  return { meta, done: new Set(meta.keys()), gaps: new Set(), warnings: error ? [error] : [] };
}

/** Browser cache entry for a finished lookup. */
export const toCacheEntry = ({ g, c, u }) => {
  const entry = { g, c, t: Date.now() };
  if (u) { entry.u = u; }
  return entry;
};
