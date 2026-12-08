/** The one shared, mutable record of what is on screen. */
export const AppState = {
  isDemo: true,
  rawDataset: null,
  historySummary: null,
  spotifyApiOnly: false,
  activeLens: 'all',
  nodeScaleMultiplier: 1.0,
  layers: { genres: true, artists: true, tracks: true, historySongs: true, edges: true, labels: true },
  nodes: [],
  edges: [],
  nodeMap: new Map(),
  pulseParticles: [],
  hoveredNode: null,
  selectedNode: null
};
