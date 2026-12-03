const ORDER = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// The stored facing is a schematic slot, not a confirmed window direction.
// Until the plate marks the windows, the card shows every photo for the floor.
export function photosFor(index, block, floor) {
  if (!index || block === 'IV') return null;
  const byFloor = index[block];
  if (!byFloor) return null;
  const floors = Object.keys(byFloor).map(Number).filter((n) => Number.isFinite(n));
  if (!floors.length) return null;
  const target = Number(floor);
  const exact = floors.includes(target);
  const chosen = exact
    ? target
    : floors.reduce((best, n) => (Math.abs(n - target) < Math.abs(best - target) ? n : best));
  const photos = [...byFloor[String(chosen)]].sort(
    (a, b) => ORDER.indexOf(a.dir) - ORDER.indexOf(b.dir) || String(a.side || '').localeCompare(String(b.side || '')),
  );
  return { floor: chosen, nearest: !exact, photos };
}
