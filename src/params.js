// URL parameters that reach the DOM. Only these values are accepted; anything else is dropped.
import { PROJECT, BLOCK_IDS } from './project.config.js';
export { BLOCK_IDS };
const VIEWS = new Set(['intro', 'towers', 'block', 'floor', 'neighborhood', '3d', 'render']);

export function validBlock(value) {
  const id = String(value || '').trim();
  return BLOCK_IDS.includes(id) ? id : null;
}

export function validFloor(value) {
  if (value == null || String(value).trim() === '') return null;
  if (!/^\d{1,2}$/.test(String(value).trim())) return null;
  const n = Number(value);
  return n >= PROJECT.geometry.residentialFrom && n <= PROJECT.geometry.residentialTo ? n : null;
}

export function validLight(value) {
  // Sunset and night are gone. An old link still opens the 3D view, in daylight.
  if (value === 'day' || value === 'golden' || value === 'night') return 'day';
  return null;
}

export function validQuality(value) {
  return value === 'low' || value === 'high' ? value : null;
}

export function validView(value) {
  return VIEWS.has(value) ? value : null;
}

export function validAptId(value) {
  const id = String(value || '').trim();
  return new RegExp(`^(${BLOCK_IDS.join('|')})-\\d{2}-\\d{3}$`).test(id) ? id : null;
}
