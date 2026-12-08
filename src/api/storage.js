/**
 * The one place the app touches localStorage. Every call is safe when storage is
 * missing, full or blocked: reads fall back, writes report failure instead of throwing.
 * Keys keep the `orbitune_` prefix; cached payloads carry a version suffix (`_v1`).
 */

export const STORAGE_PREFIX = 'orbitune_';

/** `versionedKey('artist_meta', 1)` -> `orbitune_artist_meta_v1`. */
export function versionedKey(name, version) {
  return `${STORAGE_PREFIX}${name}_v${version}`;
}

export function getRaw(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Returns false when the browser refused the write (quota, private mode). */
export function setRaw(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

/** Parsed JSON stored under `key`, or `fallback` when missing, unreadable or not JSON. */
export function getJson(key, fallback = null) {
  const raw = getRaw(key);
  if (!raw) {return fallback;}
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setJson(key, value) {
  return setRaw(key, JSON.stringify(value));
}

/** Moves every `fromPrefix*` key to `toPrefix*`, never overwriting a key that already exists. */
export function migratePrefix(fromPrefix, toPrefix) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(fromPrefix)) {continue;}
      const renamed = toPrefix + key.slice(fromPrefix.length);
      if (localStorage.getItem(renamed) === null) {localStorage.setItem(renamed, localStorage.getItem(key));}
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}
