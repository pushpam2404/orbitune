/**
 * Everything around the galaxy: top bar (search, History import/export/source-toggle,
 * view settings, Spotify), the Time & Memory Lens bar, mobile camera controls,
 * the side panel (Clusters | Memories | Songs ⇄ Details), the caption, enrichment
 * status counter, and loading state.
 */
import { SPOTIFY_LOGIN_URL, logout } from '../api/backendClient.js';
import { itemMetaLabel } from './detailPanel.js';
import { escapeHtml as esc } from './escapeHtml.js';
import { updateEnrichmentStatus } from './hudEnrichment.js';
import { createLegend } from './hudLegend.js';
import { createLensBar } from './hudLens.js';
import { createSettingsPanel } from './hudSettings.js';
import {
  springIn,
  animateDialogIn,
  animateDialogOut,
  transitionViews,
  attachPressFeedback
} from './motionFx.js';

const KIND_LABEL = { genre: 'Cluster', artist: 'Artist', track: 'Song' };
const KIND_ORDER = { genre: 0, artist: 1, track: 2 };
const MAX_RESULTS = 14;

const $ = (id) => document.getElementById(id);

/** "2024" for one year, "2020–2026" for several. `years` must be sorted. */
export const yearRange = (years) => (years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0] ?? ''));

export class Hud {
  /**
   * @param {object} state  AppState (layers, nodes, activeLens, spotifyApiOnly)
   * @param {object} cb     callbacks
   */
  constructor(state, cb) {
    this.state = state;
    this.cb = cb;
    this.authStatus = null;
    this.activeTab = 'clusters'; // 'clusters' | 'memories' | 'songs'
    this.initSearch();
    this.legend = createLegend(state, cb, { setLens: (lens) => this.lens.setLens(lens) });
    this.settings = createSettingsPanel(state, cb);
    this.lens = createLensBar(state, cb, { onApplied: () => this.legend.refresh() });
    this.initMobileCamControls();
    this.initSidePanel();
    this.initHistoryDialog();
    this.initSpotifyButton();
    $('reset-camera-btn').addEventListener('click', () => this.cb.onResetCamera());
    setTimeout(() => {
      attachPressFeedback('.btn, .lens-pill, .panel-tab, .mini-pill, .sub-tab, .cam-ctrl-btn, .pill-action');
    }, 150);
  }

  /* ---------- Mobile Camera Quick Controls ---------- */

  initMobileCamControls() {
    $('cam-zoom-in-btn')?.addEventListener('click', () => this.cb.onZoomStep?.(0.7));
    $('cam-zoom-out-btn')?.addEventListener('click', () => this.cb.onZoomStep?.(1.4));
    $('cam-reset-btn')?.addEventListener('click', () => this.cb.onResetCamera?.());
  }

  /* ---------- Search ---------- */

  initSearch() {
    const input = $('search-input');
    const list = $('search-results');
    let results = [];
    let active = -1;

    const close = () => {
      list.hidden = true;
      active = -1;
    };
    const choose = (node) => {
      input.value = '';
      close();
      input.blur();
      this.cb.onSelectNode(node);
    };
    const highlight = () => {
      [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    };

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      if (!q) { return close(); }
      results = this.state.nodes
        .filter(n => {
          // Hidden layers stay searchable; choosing a hidden node turns its layer back on.
          if (n.name?.toLowerCase().includes(q)) { return true; }
          if (n.connectedArtists?.[0]?.toLowerCase().includes(q)) { return true; }
          if (n.history?.peakEra?.toLowerCase().includes(q)) { return true; }
          if (n.history?.statusLabel?.toLowerCase().includes(q)) { return true; }
          if (q === 'dormant' && n.history?.tags?.includes('dormant')) { return true; }
          if ((q === 'past' || q === 'past fav' || q === 'favorite') && n.history?.tags?.includes('past_fav')) { return true; }
          return false;
        })
        .sort((a, b) =>
          (a.name.toLowerCase().startsWith(q) ? 0 : 1) - (b.name.toLowerCase().startsWith(q) ? 0 : 1)
          || KIND_ORDER[a.type] - KIND_ORDER[b.type]
          || (b.history?.plays || b.plays || 0) - (a.history?.plays || a.plays || 0))
        .slice(0, MAX_RESULTS);

      list.replaceChildren(...(results.length ? results.map(n => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        const dot = document.createElement('span');
        dot.className = 'chip-dot';
        dot.style.background = n.color;
        const textWrap = document.createElement('span');
        textWrap.className = 'result-main';
        const name = document.createElement('span');
        name.className = 'result-name';
        name.textContent = n.name;
        textWrap.append(name);
        if (n.type === 'track' && n.connectedArtists?.[0]) {
          const sub = document.createElement('span');
          sub.className = 'result-sub';
          sub.textContent = n.connectedArtists[0];
          textWrap.append(sub);
        }
        const kind = document.createElement('span');
        kind.className = 'result-kind';
        const meta = n.type !== 'genre' ? itemMetaLabel(n) : `${n.neighbors?.size || 0} artists`;
        kind.textContent = meta || KIND_LABEL[n.type];
        li.append(dot, textWrap, kind);
        li.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          choose(n);
        });
        return li;
      }) : [Object.assign(document.createElement('li'), { textContent: 'Nothing by that name or era in your universe' })]));
      list.hidden = false;
      springIn(list, { y: 6, scale: 0.98, visualDuration: 0.25 });
      active = results.length ? 0 : -1;
      highlight();
    });

    // Global keyboard shortcuts: ⌘K, Ctrl+K, or "/" to focus search
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.focus();
        input.select();
      } else if (e.key === '/' && document.activeElement !== input && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        input.focus();
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && list.hidden) {
        input.blur();
        return;
      }
      if (list.hidden) { return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!results.length) { return; }
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
        highlight();
      } else if (e.key === 'Enter' && results[active]) {
        choose(results[active]);
      } else if (e.key === 'Escape') {
        close();
      }
    });
    input.addEventListener('blur', () => setTimeout(close, 150));
  }

  /* ---------- Time & Memory Lens bar ---------- */

  /* ---------- View settings ---------- */

  /* ---------- Side panel (Clusters | Memories | Songs) with smooth mobile gestures ---------- */

  initSidePanel() {
    $('detail-back-btn').addEventListener('click', () => this.cb.onBack());

    document.querySelectorAll('.panel-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setSideTab(btn.dataset.tab);
        if (this.isPhone() && !this.sheetOpen) { this.setSheet(true); }
      });
    });

    const panel = $('side-panel');
    const handle = $('sheet-handle');
    let drag = null;

    handle.addEventListener('click', () => {
      if (this.isPhone()) { this.setSheet(!this.sheetOpen); }
    });

    // Mobile sheet drag: never hijack taps on buttons/tabs; only capture after > 7px vertical drag
    panel.addEventListener('pointerdown', (e) => {
      if (!this.isPhone()) { return; }
      const isInteractive = e.target.closest?.('button:not(#sheet-handle), a, input, .panel-tabs');
      if (isInteractive && this.sheetOpen) { return; }

      const onHandleOrHeader = e.target === handle || handle.contains(e.target) || e.target.closest?.('.panel-header-row');
      const scrollEl = !$('detail-view').hidden ? $('detail-view') : $('cluster-view');
      const atScrollTop = (scrollEl?.scrollTop || 0) <= 2;

      if (!this.sheetOpen || onHandleOrHeader || atScrollTop) {
        drag = {
          pointerId: e.pointerId,
          startY: e.clientY,
          moved: 0,
          captured: false,
          onHandleOrHeader: Boolean(onHandleOrHeader),
          isInteractive: Boolean(isInteractive)
        };
      }
    });

    panel.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.pointerId) { return; }
      const dy = e.clientY - drag.startY;

      // If open and user is scrolling down the list (dy < 0) inside content, let native scroll work
      if (this.sheetOpen && !drag.onHandleOrHeader && dy < 0) {
        drag = null;
        return;
      }

      if (!drag.captured && Math.abs(dy) > 8) {
        drag.captured = true;
        try { panel.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }

      if (!drag.captured) { return; }
      drag.moved = dy;
      const base = this.sheetOpen ? 0 : panel.offsetHeight - this.peekHeight();
      panel.style.transition = 'none';
      panel.style.transform = `translateY(${Math.max(0, base + drag.moved)}px)`;
    });

    const endDrag = (e) => {
      if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.pointerId)) { return; }
      const { moved, captured, onHandleOrHeader, isInteractive } = drag;
      drag = null;
      panel.style.transition = '';
      panel.style.transform = '';

      if (!captured) {
        if (!this.sheetOpen && onHandleOrHeader && !isInteractive) {
          this.setSheet(true);
        }
        return;
      }
      if (Math.abs(moved) > 28) {
        this.setSheet(moved < 0);
      } else {
        this.setSheet(this.sheetOpen);
      }
    };

    panel.addEventListener('pointerup', endDrag);
    panel.addEventListener('pointercancel', endDrag);
    this.sheetOpen = false;
    this.setSheet(false);
  }

  setSideTab(tab) {
    this.activeTab = tab || 'clusters';
    const titles = { clusters: 'Clusters', memories: 'Memories', songs: 'Songs' };
    $('side-panel-heading').textContent = titles[this.activeTab] || 'Clusters';
    document.querySelectorAll('.panel-tab').forEach(btn => {
      const active = btn.dataset.tab === this.activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $('cluster-list').hidden = this.activeTab !== 'clusters';
    $('memories-list').hidden = this.activeTab !== 'memories';
    $('songs-browser').hidden = this.activeTab !== 'songs';

    if (this.activeTab === 'memories') { this.legend.renderMemoriesView(); }
    if (this.activeTab === 'songs') { this.legend.renderSongsBrowser(); }
  }

  isPhone() {
    return window.innerWidth <= 760;
  }

  peekHeight() {
    return 88;
  }

  setSheet(open) {
    this.sheetOpen = open;
    document.body.classList.toggle('sheet-open', open);
    $('sheet-handle').setAttribute('aria-expanded', String(open));
    $('sheet-handle').setAttribute('aria-label', open ? 'Lower panel' : 'Raise panel');
    this.cb.onSheetChange?.();
  }

  sheetCover() {
    if (!this.isPhone()) { return 0; }
    return this.sheetOpen ? $('side-panel').offsetHeight + 10 : this.peekHeight() + 10;
  }

  showClusters() {
    document.body.classList.remove('showing-details');
    transitionViews($('detail-view'), $('cluster-view'), 'backward');
  }

  showDetails() {
    document.body.classList.add('showing-details');
    $('detail-view').scrollTop = 0;
    transitionViews($('cluster-view'), $('detail-view'), 'forward');
    if (this.isPhone()) { this.setSheet(true); }
  }

  /* ---------- History Import, Source Mode & Export Dialog ---------- */

  initHistoryDialog() {
    const dialog = $('history-dialog');
    const openBtn = $('history-btn');
    const closeBtn = $('history-close-btn');
    const folderBtn = $('import-folder-btn');
    const filesBtn = $('import-files-btn');
    const localBtn = $('use-local-history-btn');
    const folderInput = $('history-folder-input');
    const filesInput = $('history-files-input');
    const dropzone = $('history-dropzone');
    const exportJsonBtn = $('export-json-btn');
    const exportCsvBtn = $('export-csv-btn');
    const mergedBtn = $('mode-merged-btn');
    const spotifyOnlyBtn = $('mode-spotify-only-btn');
    const removeHistoryBtn = $('remove-history-btn');

    const closeDialog = async () => {
      await animateDialogOut(dialog);
      dialog.close();
    };

    openBtn.addEventListener('click', () => {
      this.setHistoryFeedback(null);
      this.updateHistoryDialogStatus();
      this.settings.syncHistoryToggleUI();
      dialog.showModal();
      animateDialogIn(dialog);
    });
    closeBtn.addEventListener('click', () => { void closeDialog(); });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) { void closeDialog(); }
    });

    mergedBtn?.addEventListener('click', () => {
      this.cb.onToggleHistorySongs?.(true);
      this.settings.syncHistoryToggleUI();
      this.updateHistoryDialogStatus();
    });
    spotifyOnlyBtn?.addEventListener('click', () => {
      this.cb.onToggleHistorySongs?.(false);
      this.settings.syncHistoryToggleUI();
      this.updateHistoryDialogStatus();
      void closeDialog();
    });
    removeHistoryBtn?.addEventListener('click', () => {
      void (async () => {
        await this.cb.onRemoveHistory?.();
        this.settings.syncHistoryToggleUI();
        this.updateHistoryDialogStatus();
        await closeDialog();
      })();
    });

    folderBtn.addEventListener('click', () => folderInput.click());
    filesBtn.addEventListener('click', () => filesInput.click());
    localBtn.addEventListener('click', () => {
      this.cb.onUseLocalHistory?.();
      dialog.close();
    });

    const handleFiles = async (fileList) => {
      if (!fileList || !fileList.length) { return; }
      this.setHistoryFeedback(`Reading ${fileList.length === 1 ? '1 file' : `${fileList.length} files`}…`, false);
      try {
        await this.cb.onImportFiles?.(fileList, (message) => this.setHistoryFeedback(message, false));
        this.updateHistoryDialogStatus();
        this.setHistoryFeedback('Imported and mapped.', false);
        setTimeout(() => {
          if (dialog.open) { dialog.close(); }
        }, 550);
      } catch (error) {
        this.setHistoryFeedback(error.message || 'Failed to import files.', true);
      }
    };

    folderInput.addEventListener('change', (e) => {
      void handleFiles(e.target.files);
      folderInput.value = '';
    });
    filesInput.addEventListener('change', (e) => {
      void handleFiles(e.target.files);
      filesInput.value = '';
    });

    ['dragenter', 'dragover'].forEach(ev => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(ev => {
      dropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
      });
    });
    // A dropped folder arrives as one entry, not its files, so walk directories ourselves.
    const readEntry = (entry) => new Promise((resolve) => {
      if (entry.isFile) { entry.file((f) => resolve([f]), () => resolve([])); return; }
      const reader = entry.createReader();
      const all = [];
      const next = () => reader.readEntries(async (batch) => {
        if (!batch.length) {
          const nested = await Promise.all(all.map(readEntry));
          return resolve(nested.flat());
        }
        all.push(...batch);
        next();
      }, () => resolve([]));
      next();
    });
    dropzone.addEventListener('drop', (e) => {
      const dt = e.dataTransfer;
      // Entries must be taken synchronously; the DataTransfer is emptied after the first await.
      const entries = Array.from(dt?.items || []).map(item => item.webkitGetAsEntry?.()).filter(Boolean);
      if (entries.some(en => en.isDirectory)) {
        void Promise.all(entries.map(readEntry)).then((nested) => handleFiles(nested.flat()));
      } else if (dt?.files?.length) {
        void handleFiles(dt.files);
      }
    });

    exportJsonBtn.addEventListener('click', () => this.cb.onExportJson?.());
    exportCsvBtn.addEventListener('click', () => this.cb.onExportCsv?.());
  }

  setHistoryFeedback(message, isError = false) {
    const el = $('history-feedback');
    if (!message) {
      el.hidden = true;
      return;
    }
    el.textContent = message;
    el.className = `history-feedback${isError ? ' is-error' : ''}`;
    el.hidden = false;
  }

  updateHistoryDialogStatus() {
    const box = $('history-status-box');
    const localBtn = $('use-local-history-btn');
    const hm = this.state.rawDataset?.historyMeta;
    const local = this.authStatus?.localHistory;
    const spotifyOnly = Boolean(this.state.spotifyApiOnly || this.state.layers.historySongs === false);
    const loggedIn = Boolean(this.authStatus?.loggedIn);
    const hasHistory = Boolean(hm?.validPlays || this.state.historySummary);

    // Only offer what applies: the source choice needs Spotify, removing needs history,
    // exporting needs a real universe.
    $('mode-merged-btn').hidden = $('mode-spotify-only-btn').hidden = !loggedIn;
    $('remove-history-btn').hidden = !hasHistory;
    $('history-source-mode-section').hidden = !loggedIn && !hasHistory;
    $('history-export-section').hidden = Boolean(this.state.isDemo);

    if (local?.available) {
      localBtn.hidden = false;
      localBtn.textContent = `Load "${local.sourceFolder}" (${local.validPlays.toLocaleString()} plays)`;
    } else {
      localBtn.hidden = true;
    }

    if (spotifyOnly) {
      box.innerHTML = `
        <div class="status-pill-row">
          <span class="status-dot is-active"></span>
          <strong>Spotify API Mode: History-only songs hidden</strong>
        </div>
        <p class="status-detail">Showing only the artists and songs returned by the Spotify API. Switch back to "Spotify + History Songs" anytime to restore all historical plays.</p>
      `;
    } else if (hm?.validPlays) {
      const years = Object.keys(hm.years || {}).sort();
      const yearSpan = years.length ? yearRange(years) : `${hm.firstDate} to ${hm.lastDate}`;
      box.innerHTML = `
        <div class="status-pill-row">
          <span class="status-dot is-active"></span>
          <strong>Active History: ${hm.validPlays.toLocaleString()} plays (${esc(hm.totalHours?.toLocaleString() || '—')} hrs)</strong>
        </div>
        <p class="status-detail">Spanning ${esc(yearSpan)} (${esc(hm.firstDate)} to ${esc(hm.lastDate)}) · Source: ${esc(hm.sourceFolder || 'Imported')}${hm.connectedSpotify ? ' · Merged with live Spotify' : ''}</p>
      `;
    } else if (local?.available) {
      box.innerHTML = `
        <div class="status-pill-row">
          <span class="status-dot"></span>
          <strong>Detected in project folder: ${esc(local.sourceFolder)}</strong>
        </div>
        <p class="status-detail">${local.validPlays.toLocaleString()} plays (${esc(local.totalHours)} hrs) across ${esc(local.fileCount)} files (${esc(local.firstDate)} to ${esc(local.lastDate)}).</p>
      `;
    } else {
      box.innerHTML = `
        <div class="status-pill-row">
          <span class="status-dot"></span>
          <strong>No streaming history imported yet</strong>
        </div>
        <p class="status-detail">Select your Spotify Extended Streaming History folder or JSON files below to merge multi-year play history into your galaxy.</p>
      `;
    }
  }

  updateHistoryButtonBadge() {
    const btn = $('history-btn');
    const hm = this.state.rawDataset?.historyMeta;
    const includeHistory = !this.state.spotifyApiOnly && this.state.layers.historySongs !== false;
    if (hm?.validPlays && includeHistory) {
      const k = hm.validPlays >= 1000 ? `${(hm.validPlays / 1000).toFixed(1)}k` : hm.validPlays;
      btn.textContent = `History · ${k}`;
      btn.classList.add('has-history');
    } else {
      btn.textContent = 'History';
      btn.classList.remove('has-history');
    }
  }

  /* ---------- Caption, enrichment counter, notice, loading ---------- */

  setCaption(title, stats) {
    $('universe-title').textContent = title;
    $('universe-stats').textContent = stats || '';
  }

  updateEnrichmentStatus(status) {
    updateEnrichmentStatus(status);
  }

  setNotice(text, action) {
    const notice = $('universe-notice');
    if (!text) {
      notice.hidden = true;
      return;
    }
    notice.replaceChildren(document.createTextNode(`${text} `));
    if (action) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = action.label;
      btn.addEventListener('click', action.run);
      notice.append(btn);
    }
    notice.hidden = false;
  }

  setLoading(loading, title = 'Charting your universe', body = 'Grouping every artist by sound.') {
    if (title) { $('loading-title-text').textContent = title; }
    if (body) { $('loading-body-text').textContent = body; }
    $('loading-overlay').hidden = !loading;
    document.body.classList.toggle('is-loading', loading);
    $('side-panel').setAttribute('aria-busy', String(Boolean(loading)));
  }

  /* ---------- Spotify ---------- */

  initSpotifyButton() {
    $('spotify-btn').addEventListener('click', () => {
      const status = this.authStatus || {};
      if (!status.configured) {
        $('setup-redirect-uri').textContent = status.redirectUri || `${location.origin}/api/auth/callback`;
        $('setup-dialog').showModal();
        return;
      }
      if (!status.loggedIn || this.needsReconnect()) {
        window.location.href = SPOTIFY_LOGIN_URL;
        return;
      }
      if (confirm('Disconnect Spotify from Orbitune on this browser?')) {
        void logout().catch(() => {}).then(() => {
          this.setAuthStatus({ ...status, loggedIn: false, missingScopes: [] });
          this.cb.onDisconnected();
        });
      }
    });
  }

  needsReconnect() {
    return Boolean(this.authStatus?.loggedIn && this.authStatus?.missingScopes?.length);
  }

  setAuthStatus(status) {
    this.authStatus = status;
    const btn = $('spotify-btn');
    btn.classList.toggle('is-connected', Boolean(status.loggedIn) && !this.needsReconnect());
    btn.classList.toggle('needs-reconnect', this.needsReconnect());
    btn.textContent = !status.loggedIn ? 'Connect Spotify' : (this.needsReconnect() ? 'Reconnect Spotify' : 'Spotify');
    btn.title = status.loggedIn && !this.needsReconnect() ? 'Connected. Click to disconnect.' : '';
  }
}
