import { addLangs } from './i18n-rtl.js';
// Sakeni by Biograpi Living. Measurements and wording for the site live in this file.
// Counts are from the biograpi.ge catalogue; levels from the info card and the penthouse SA sheet.
// Floors -1 to 7 are commercial, parking and offices: they are drawn as the podium only.
// Parking, offices, commercial space and the penthouse level are not part of this site.

export const PROJECT = {
  id: 'sakeni',
  commitMeta: 'sakeni-commit',
  storage: {
    lang: 'sakeni-lang',
    overview: 'sakeni-overview',
    chunk: 'sakeni-chunk-reload',
  },
  siteUrl: 'https://sakeni.biograpi.ge/',
  name: { ka: 'საკენი', en: 'Sakeni', ru: 'Сакени' },
  brandLine: { ka: 'ბიოგრაფი ლივინგ', en: 'Biograpi Living', ru: 'Биографи Ливинг' },
  // One residential tower. The id is the site block code.
  block: { id: 'SK' },
  blocks: [
    // mark: the letter on the tower pin (the code SK means nothing to a buyer).
    { id: 'SK', top: 35, mark: 'S', name: { ka: 'საკენი', en: 'Sakeni', ru: 'Сакени' }, storeys: { ka: 'სართულები 8–35', en: 'Floors 8–35', ru: 'Этажи 8–35' } },
  ],
  geometry: {
    aboveGround: 37,
    belowGround: 2,
    // Roof over the two-level penthouse floor (36 at +128.66, upper level +132.26; SA sheet).
    structuralHeightM: 136,
    residentialFrom: 8,
    residentialTo: 35,
    apartmentsPerFloor: 14,
    // Floor 36 is at +128.66 (penthouse SA sheet); 3.30 m a floor below it puts floor 8
    // at +36.26, on top of the podium (floors -1 to 7). Ceilings are 3.00 m.
    floorToFloorM: 3.3,
    firstResidentialElevationM: 36.26,
    ceilingM: 3.0,
    podiumTopM: 36.26,
  },
  podium: {
    commercialM2: 2735,
    commercial: 'ground',
  },
  // One floor plate for every residential floor (14 plans; on six floors plans 1 and 2 are one apartment).
  plates: { P: Array.from({ length: 28 }, (_, i) => i + 8) },
  map: {
    lat: 41.727351265562184,
    lng: 44.76032504340735,
    // The middle of the podium on Vazha-Pshavela Ave (OSM way 1385786420).
    google: 'https://www.google.com/maps/search/?api=1&query=41.727351,44.760325',
  },
  // As published on biograpi.ge (project page: "ვაჟა-ფშაველას გამზ. N25", "Vazha-Pshavela Ave. N25").
  address: {
    ka: 'ვაჟა-ფშაველას გამზ. N25, საბურთალო, თბილისი',
    en: 'Vazha-Pshavela Ave. N25, Saburtalo, Tbilisi',
    ru: 'пр. Важа-Пшавела N25, Сабуртало, Тбилиси',
  },
  contact: {
    phone: '0322 500 505',
    tel: 'tel:+995322500505',
    whatsappPhone: '577 35 35 81',
    whatsapp: 'https://api.whatsapp.com/send?phone=995577353581',
  },
  // The lead form stays the existing stub. Nothing is posted until a URL is set on purpose.
  lead: { url: '' },
};

export const BLOCK_IDS = PROJECT.blocks.map((b) => b.id);
export const blockInfo = (id) => PROJECT.blocks.find((b) => b.id === id) || null;
export const blockTop = (id) => blockInfo(id)?.top ?? PROJECT.geometry.residentialTo;

export function floorElevation(floor) {
  const g = PROJECT.geometry;
  if (floor >= g.residentialFrom && floor <= g.residentialTo) {
    return Math.round((g.firstResidentialElevationM + (floor - g.residentialFrom) * g.floorToFloorM) * 100) / 100;
  }
  if (floor === 1) return 0;
  return null;
}

export function floorTop(floor) {
  const g = PROJECT.geometry;
  const base = floorElevation(floor);
  if (base == null) return null;
  if (floor < g.residentialTo) return floorElevation(floor + 1);
  return Math.round((base + g.ceilingM) * 100) / 100;
}

export function plateOf(floor) {
  const f = Number(floor);
  return Object.keys(PROJECT.plates).find((k) => PROJECT.plates[k].includes(f)) || null;
}

addLangs(PROJECT);
