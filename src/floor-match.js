// One rule for "which apartments does this floor show?"
// The tower highlight and the floor panel both use it, so a green floor cannot open empty.

export function floorNumber(floor) {
  const n = Number(floor);
  return Number.isFinite(n) ? n : null;
}

export function apartmentsOnFloor(apartments, blockId, floor) {
  const n = floorNumber(floor);
  if (!blockId || n == null) return [];
  return apartments.filter((a) => a.block === blockId && floorNumber(a.floor) === n);
}

export function freeOnFloor(apartments, blockId, floor) {
  return apartmentsOnFloor(apartments, blockId, floor).filter((a) => a.status === 'available');
}

// free: at least one თავისუფალი apartment.
// none: the block has inventory, but this floor has nothing free.
// nodata: the block has no apartments yet (Block IV, sales have not started).
export function floorBandState(apartments, blockId, floor) {
  const list = apartments || [];
  if (!list.some((a) => a.block === blockId)) return 'nodata';
  return freeOnFloor(list, blockId, floor).length > 0 ? 'free' : 'none';
}

export function floorIsGreen(apartments, blockId, floor) {
  return floorBandState(apartments, blockId, floor) === 'free';
}

// Free apartments stay green. The brand brick is a UI fill, not the free-status colour.
// Red is unchanged. Reserved, queue, not-for-sale and sold are not free.
export const FLOOR_BAND_GREEN = 'rgba(139, 155, 70, 0.58)';
export const FLOOR_BAND_RED = 'rgba(210, 42, 36, 0.58)';

export function floorBandFill(apartments, blockId, floor) {
  const state = floorBandState(apartments, blockId, floor);
  if (state === 'nodata') return null;
  return state === 'free' ? FLOOR_BAND_GREEN : FLOOR_BAND_RED;
}

// Share of free apartments on the floor, for the proportional band: green for the
// free share, red for the rest. Same "free" rule as above (status available).
export function floorFreeShare(apartments, blockId, floor) {
  const rows = apartmentsOnFloor(apartments || [], blockId, floor);
  const free = rows.filter((a) => a.status === 'available').length;
  return { free, total: rows.length, share: rows.length ? free / rows.length : 0 };
}

// SVG fill for a floor band. A floor that is all free or has nothing free keeps the
// solid colour. A mixed floor gets a hard-stop gradient: green from the left for the
// free share, red for the rest. Returns { fill, def } where def is the <linearGradient>
// to put in <defs> (empty when the fill is solid).
export function floorShareFill(apartments, blockId, floor, green = FLOOR_BAND_GREEN, red = FLOOR_BAND_RED, prefix = 'fs') {
  const state = floorBandState(apartments, blockId, floor);
  if (state === 'nodata') return { fill: null, def: '' };
  const { share } = floorFreeShare(apartments, blockId, floor);
  if (share <= 0) return { fill: red, def: '' };
  if (share >= 1) return { fill: green, def: '' };
  const id = `${prefix}-${String(blockId).replace(/[^A-Za-z0-9_-]/g, '')}-${floor}`;
  const pct = `${(share * 100).toFixed(2)}%`;
  const def = `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${green}"/><stop offset="${pct}" stop-color="${green}"/><stop offset="${pct}" stop-color="${red}"/><stop offset="1" stop-color="${red}"/></linearGradient>`;
  return { fill: `url(#${id})`, def };
}

/** What the floor panel lists. An empty status set means every apartment on the floor. */
export function listedOnFloor(apartments, blockId, floor, statuses) {
  const rows = apartmentsOnFloor(apartments, blockId, floor);
  if (!statuses || statuses.size === 0) return rows;
  return rows.filter((a) => statuses.has(a.status));
}
