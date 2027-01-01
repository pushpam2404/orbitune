# Orbitune

[![CI](https://github.com/pushpam2404/orbitune/actions/workflows/ci.yml/badge.svg)](https://github.com/pushpam2404/orbitune/actions/workflows/ci.yml)

This is my Spotify history as a galaxy you can fly around: 51,706 plays from 2020 to 2026, 3,326 artists and 7,756 songs, sorted by hand into 25 clusters.

Live: https://orbitune-music.vercel.app

![The whole galaxy: 25 clusters, with Bollywood the biggest](docs/screenshots/overview.jpg)

Every cluster has a sun. Artists circle it as planets, and the more I played them the bigger they are and the closer they sit. Their songs are the moons, most played on the inside, spread evenly over the rings. A play counts once it passes 30 seconds, so the 1,115 artists I only ever skipped are there too, as the smallest dots. The clusters float around a hollow middle, and you can turn the whole thing any way you like. Ones that sound alike start out as neighbours.

## What you can do

- Click a cluster, artist or song to fly there and read its story: plays, hours, first and last listen, plays per year.
- Click a year, or press "Play the years", and the planets resize to what I played that year.
- Open Memories for songs I used to have on repeat, songs I haven't heard in a while, all-time staples and what's in rotation now.
- Search with `/`. The selected item and year are in the URL, so any view can be linked.

| A cluster | An artist | One year |
|---|---|---|
| ![The Punjabi cluster](docs/screenshots/cluster.jpg) | ![Arijit Singh with songs as moons](docs/screenshots/artist.jpg) | ![The galaxy in 2024](docs/screenshots/year-2024.jpg) |

| Phone | Phone, artist |
|---|---|
| ![Phone overview](docs/screenshots/mobile-overview.jpg) | ![Arijit Singh on a phone](docs/screenshots/mobile-artist.jpg) |

## How the clusters work

The first version found clusters with an algorithm (Louvain on genre tags). It kept mixing things up, because public genre tags are thin for Indian artists and wrong for anyone who shares a name. So now it's a list: [`data/artists.csv`](data/artists.csv) gives every artist exactly one cluster.

The rule is scene first, then sound. Language and scene decide where that's what defines the music (Punjabi, Desi Hip-Hop, South Indian Film). Everything else is split by sound (R&B & Soul, EDM & House). Small artists I know little about were placed from public genre data and their song titles, so some of those are best guesses.

To move an artist, edit their line in the CSV and run `npm run build:universe`. The build stops if an artist has no cluster.

## How it is put together

```text
private/snapshot.json (my laptop only)  +  data/*.csv, *.json
        |  npm run build:universe   positions, sizes, yearly counts
        v
public/universe.json  (1.3 MB, about 450 KB gzipped)
        |
        v
Vite + Three.js page, no backend
```

- `scripts/` builds the map. Positions are worked out once and saved, and no two planets or clusters overlap.
- `src/scene/` draws it. All planets and moons, about 11,000 of them, are one instanced mesh: each is a flat quad that a shader shades as a sphere.
- `src/ui/` is the panel, search, year bars and details, in plain JavaScript.
- `src/data/` unpacks the file and holds the filters.

The raw Spotify export has IP addresses, devices and countries in it. None of that is in this repo or on the site: only artists, songs, play counts and dates.

The older version, where you could log in with Spotify and map your own history, is in the git history up to commit `492b282`.

## Running it

You need Node 20.19 or newer.

```bash
git clone https://github.com/pushpam2404/orbitune.git
cd orbitune
npm install
npm run dev              # http://127.0.0.1:5180
```

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production bundle into `dist/` |
| `npm run build:universe` | Rebuilds `public/universe.json` (needs my private snapshot) |
| `npm test` | Checks the map data: one cluster each, no overlaps, year filters, play counts that add up |
| `npm run lint` | oxlint |

## Limits

- It needs WebGL 2. Without it the page only shows a message.
- The script is about 180 KB gzipped, mostly Three.js.
- I checked it in desktop Chrome at desktop and phone sizes, not on a real low-end phone.

## License

MIT, see [LICENSE](LICENSE).
