/** Plain-language readings of a play history. "Now" is the last day of the export, for good. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Bit per memory, in the order scripts/build-universe.mjs writes them. */
export const TAG = { pastFavourite: 1, dormant: 2, rotation: 4, staple: 8 };

export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;

/** "2026-10-15" → "Oct 2026" */
export const month = (date) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

export const listeningTime = (minutes) => (minutes < 60 ? `${minutes} min` : count(Math.round(minutes / 60), 'hour'));

export const songLength = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** One sentence on how I've played an artist or song. */
export function story({ plays, tags, first, last, peakEra, guestOn }) {
  const peak = peakEra.toLowerCase();
  if (!plays && first) { return 'Only ever skipped. I never got past 30 seconds, so it doesn’t count as a play.'; }
  if (!plays) { return guestOn?.length ? 'Only here as a guest on other people’s songs.' : 'On my Spotify top list, but not in the history I downloaded.'; }
  if (plays === 1) { return `Played once, in ${month(first)}.`; }
  if (tags & TAG.pastFavourite) { return `On repeat in ${peak}, then I moved on. Last played ${month(last)}.`; }
  if (tags & TAG.dormant) { return `Mostly ${peak}. Haven’t touched it since ${month(last)}.`; }
  if (tags & TAG.staple) { return `I’ve kept coming back to this since ${first.slice(0, 4)}.`; }
  if (tags & TAG.rotation) { return `In rotation as of ${month(last)}.`; }
  return `Mostly ${peak}. Last played ${month(last)}.`;
}
