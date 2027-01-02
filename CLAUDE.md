# CLAUDE.md

Orbitune is Pushpam's own listening history as a 3D galaxy. Vite + Three.js, plain ES modules and CSS, no backend, no login, no import.

## Commands

```bash
npm run dev              # http://127.0.0.1:5180
npm run build:universe   # private/snapshot.json + data/* -> public/universe.json
npm test && npm run lint && npm run build
```

## Data flow

1. `private/snapshot.json`: the aggregated export. Local only, in `.git/info/exclude`.
2. `data/artists.csv` (artist,cluster), `data/clusters.json` (id, name, colour; its order is the order round the galaxy), `data/same-artist.json` (duplicate spellings), `private/hidden.json` (artists left off the site).
3. `scripts/build-universe.mjs` + `scripts/layout.mjs` compute sizes, positions and orbits, and fail if an artist has no cluster.
4. `src/data/universe.js` unpacks `public/universe.json`; `src/data/lenses.js` holds the year and memory filters.
5. `src/scene/` draws: `bodies` (two instanced impostor meshes, borders then faces, with the lines drawn in between), `focus` (what is visible), `flight` (camera), `labels`, `links`, `pick`. `src/ui/` is the DOM.

## Rules

- **Clusters are hand-made and final.** `data/artists.csv` is the source of truth. Scene first, then sound. One cluster per artist, never an "unknown" group. Don't bring back automatic clustering or runtime genre lookups.
- **Privacy.** The repo is public. Never commit `private/`, the raw export, IPs, devices, countries or hidden artist names.
- **Only real data.** No invented features, scores or copy. A play is 30 seconds or more. Skips and guest-only artists show as zero plays and the copy says so. Artists, songs, clusters and the headline must add up to the same total (build and tests check it).
- **Bodies are opaque**, lit by their own cluster's sun, in saturated colours with a dark border. No glow, bloom, nebulas or translucent shells.
- **Everything is 3D**: each cluster is a globe and the clusters form a hollow globe (`scripts/layout.mjs`). The camera has no fixed up. Don't flatten it.
- **Moon rings** (`src/data/moons.js`): most played inside, moons shared out by ring length. `onOrbit` and the vertex shader in `bodies.js` must do the same sum.
- **Lines touch what they join** and are drawn behind bodies; only moon rings pass in front.
- **Names never catch the mouse**; `labels.under` finds the one being pointed at, so dragging and scrolling work everywhere.
- **Nothing overlaps**: the layout guarantees it and the tests check it.
- **Filters apply everywhere at once**: map, labels and lists show the same set.
- **URL state**: `?node=<slug or Spotify track id>&lens=<year | memory id>`. Unknown values are ignored.
- Respect reduced motion: no opening, no drift.
