/**
 * Shifts the camera's view centre so the map sits in the free space beside the side
 * panel (or above the bottom sheet on narrow screens), easing toward the target.
 */

// Below this width the side panel becomes a bottom sheet. Keep in sync with the
// `@media (max-width: 900px)` block in src/style.css.
const SHEET_QUERY = window.matchMedia('(max-width: 900px)');

export function createViewOffset(camera, sheetCover) {
  const viewShift = { x: 0, y: 0, tx: 0, ty: 0 };
  function apply() {
    camera.setViewOffset(window.innerWidth, window.innerHeight, viewShift.x, viewShift.y, window.innerWidth, window.innerHeight);
  }
  return {
    update(snap = false) {
      const narrow = SHEET_QUERY.matches;
      viewShift.tx = narrow ? 0 : (340 + 16) / 2;
      const barBottom = narrow ? document.getElementById('top-bar').getBoundingClientRect().bottom : 0;
      viewShift.ty = narrow ? (sheetCover() - barBottom) / 2 : 0;
      if (snap === true) { viewShift.x = viewShift.tx; viewShift.y = viewShift.ty; }
      apply();
    },
    ease() {
      if (Math.abs(viewShift.tx - viewShift.x) + Math.abs(viewShift.ty - viewShift.y) < 0.5) { return; }
      viewShift.x += (viewShift.tx - viewShift.x) * 0.15;
      viewShift.y += (viewShift.ty - viewShift.y) * 0.15;
      apply();
    }
  };
}
