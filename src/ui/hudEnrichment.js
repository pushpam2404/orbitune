/**
 * Updates the exact "Pending vs. Newly Enriched on Reload" HUD counter banner.
 * Distinguishes between artists still waiting to be checked (`waitingCount`) and
 * artists whose genres were newly resolved in the background (`readyOnReloadCount`).
 */
export function updateEnrichmentStatus({ waitingCount = 0, readyOnReloadCount = 0, onApply = null } = {}) {
  const statusEl = document.getElementById('enrichment-status-banner');
  if (!statusEl) { return; }

  if (waitingCount === 0 && readyOnReloadCount === 0) {
    statusEl.hidden = true;
    statusEl.innerHTML = '';
    return;
  }

  statusEl.hidden = false;
  // Plain progress: the map refines itself while you're idle, so the button is only
  // for applying the newest genres right away.
  if (waitingCount > 0) {
    statusEl.innerHTML = `
      <span class="status-pulse-dot" aria-hidden="true"></span>
      <span>Finding genres for <strong>${waitingCount.toLocaleString()}</strong> more artists. The map refines as they arrive.</span>
      ${readyOnReloadCount > 0 ? '<button type="button" class="pill-action" data-enrich-reload>Update now</button>' : ''}
    `;
  } else {
    statusEl.innerHTML = `
      <span class="status-pulse-dot is-ready" aria-hidden="true"></span>
      <span>Genres found for <strong>${readyOnReloadCount.toLocaleString()}</strong> more artists.</span>
      <button type="button" class="pill-action" data-enrich-reload>Update map</button>
    `;
  }

  const btn = statusEl.querySelector('[data-enrich-reload]');
  if (btn) {
    btn.onclick = (e) => {
      e?.preventDefault();
      btn.disabled = true;
      btn.textContent = 'Updating…';
      if (typeof onApply === 'function') {
        onApply();
      } else {
        window.location.reload();
      }
    };
  }
}
