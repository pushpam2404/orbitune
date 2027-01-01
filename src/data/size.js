/** Planet and moon radii from play counts. Log-scaled, curved so the favourites clearly lead. */
const MOST_PLAYS = 652;

const score = (plays) => Math.min(1, Math.log1p(plays) / Math.log1p(MOST_PLAYS));

export const planetRadius = (plays) => 0.8 + 7.2 * score(plays) ** 2.1;
export const moonRadius = (plays) => 0.28 + 0.6 * score(plays);
