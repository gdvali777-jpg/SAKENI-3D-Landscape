import { readFileSync } from 'node:fs';
import { STRINGS } from '../../src/i18n.js';
import { PROJECT } from '../../src/project.config.js';
import { WA_COPY } from '../../src/data/adapter.js';
import { BLOCK_FACTS } from '../../src/block-facts.js';

const GEORGIAN = /[\u10A0-\u10FF\u1C90-\u1CBF]/;

export function georgianLetters(value) {
  return [...String(value)].filter((ch) => GEORGIAN.test(ch));
}

function pois() {
  const src = readFileSync(new URL('../../src/main.js', import.meta.url), 'utf8');
  const start = src.indexOf('const POIS = ');
  const end = src.indexOf('\n];', start);
  if (start < 0 || end < 0) throw new Error('POIS array not found');
  return Function(`return (${src.slice(start + 'const POIS = '.length, end + 2)});`)();
}

function collect(value, path, out, lang) {
  if (value == null) return;
  if (typeof value === 'string') {
    if (lang === 'en' || lang === 'ru') out.push({ path, lang, value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => collect(item, `${path}[${i}]`, out, lang));
    return;
  }
  if (typeof value !== 'object') return;
  const keys = Object.keys(value);
  if (keys.includes('en') || keys.includes('ru') || keys.includes('ka')) {
    for (const key of ['en', 'ru']) {
      if (key in value) collect(value[key], `${path}.${key}`, out, key);
    }
    for (const [key, item] of Object.entries(value)) {
      if (key === 'ka' || key === 'en' || key === 'ru') continue;
      collect(item, `${path}.${key}`, out, null);
    }
    return;
  }
  for (const [key, item] of Object.entries(value)) collect(item, `${path}.${key}`, out, lang);
}

export function enRuStrings() {
  const out = [];
  collect(STRINGS.en, 'STRINGS.en', out, 'en');
  collect(STRINGS.ru, 'STRINGS.ru', out, 'ru');
  collect(PROJECT, 'PROJECT', out, null);
  collect(WA_COPY, 'WA_COPY', out, null);
  collect(BLOCK_FACTS, 'BLOCK_FACTS', out, null);
  collect(pois(), 'POIS', out, null);
  return out;
}

export function georgianInEnRu() {
  return enRuStrings().flatMap((row) => {
    const letters = georgianLetters(row.value);
    return letters.length ? [{ ...row, letters }] : [];
  });
}
