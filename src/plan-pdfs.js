// Sales PDF slot. Numbers follow the official floor ranges. Areas stay in the inventory.
const RANGES = {
  I: [{ from: 6, to: 36, start: 1, count: 17, typ: '1' }],
  II: [
    { from: 6, to: 14, start: 1, count: 19, typ: '1' },
    { from: 15, to: 19, start: 172, count: 19, typ: '2' },
    { from: 20, to: 29, start: 267, count: 19, typ: '3' },
    { from: 30, to: 36, start: 457, count: 19, typ: '4' },
  ],
  III: [
    { from: 6, to: 14, start: 1, count: 19, typ: '1' },
    { from: 15, to: 21, start: 172, count: 19, typ: '1' },
    { from: 22, to: 30, start: 305, count: 19, typ: '1' },
    { from: 31, to: 36, start: 476, count: 19, typ: '1' },
  ],
};

export function planSlot(block, floor, number) {
  const range = (RANGES[block] || []).find((r) => floor >= r.from && floor <= r.to);
  if (!range) return null;
  const index = Number(number) - (range.start + (floor - range.from) * range.count) + 1;
  if (index < 1 || index > range.count) return null;
  return { typ: range.typ, index };
}

// Official Block I combination sheets. The index is the typical-floor slot, not a calculated area.
const COMBINED = {
  I: {
    4: 'plans/combined/I/vejini-sveri.pdf',
    5: 'plans/combined/I/vejini-sveri.pdf',
    12: 'plans/combined/I/rukhi-skuri.pdf',
    13: 'plans/combined/I/rukhi-skuri.pdf',
  },
};

export function combinedFile(apt) {
  if (!apt || apt.block !== 'I') return null;
  const slot = planSlot('I', Number(apt.floor), Number(apt.number));
  return slot ? COMBINED.I[slot.index] || null : null;
}

export function planFiles(catalog, apt) {
  if (!catalog || !apt || apt.block === 'IV') return null;
  if (apt.block === 'SK') {
    const block = catalog[apt.block];
    if (!block) return null;
    return {
      floor: block.floors?.[String(apt.floor)] || null,
      unit: block.units?.[String(apt.number)] || null,
    };
  }
  const block = catalog[apt.block];
  const slot = planSlot(apt.block, Number(apt.floor), Number(apt.number));
  if (!block || !slot) return null;
  return {
    floor: block.floors?.[String(apt.floor)] || null,
    unit: block.units?.[slot.typ]?.[String(slot.index)] || null,
  };
}
