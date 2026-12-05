import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = join(root, 'scripts/refresh-inventory.mjs');
const dataFile = join(root, 'public/data/apartments.json');
const outFile = join(root, 'public/data/inventory.json');
const source = readFileSync(script, 'utf8');
const cfg = JSON.parse(readFileSync(join(root, 'scripts/inventory.config.json'), 'utf8'));
const run = (args, env = {}) => {
  const e = { ...process.env, ...env }; if (!('BITRIX_WEBHOOK_URL' in env)) delete e.BITRIX_WEBHOOK_URL;
  return spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', env: e });
};

// A catalog that mirrors the site's own apartments (statuses as Bitrix list values).
function fixture(section = cfg.section) {
  const apts = JSON.parse(readFileSync(dataFile, 'utf8')).apartments;
  const enumId = { available: '10', reserved: '11', sold: '12', queue: '13', nfs: '14' };
  const products = apts.map((a, i) => ({
    ID: String(i), PRICE: a.status === 'available' ? '100000' : '0', CURRENCY_ID: 'USD', SECTION_ID: '5',
    PROPERTY_1: { value: enumId[a.status] ?? '12' }, PROPERTY_2: { value: String(a.floor) },
    PROPERTY_3: { value: String(a.number) }, PROPERTY_4: { value: a.block }, PROPERTY_5: { value: '20' },
  }));
  products.push({ ...products[0], ID: 'P1', PROPERTY_1: { value: '10' }, PROPERTY_5: { value: '21' } }); // parking with the same floor/number
  const dir = mkdtempSync(join(tmpdir(), 'inv-'));
  const file = join(dir, 'fx.json');
  writeFileSync(file, JSON.stringify({
    'crm.productsection.list': { result: [{ ID: '5', CATALOG_ID: '1', SECTION_ID: '0', NAME: section }] },
    'crm.product.property.list': { result: [
      { ID: '1', NAME: 'სტატუსი', PROPERTY_TYPE: 'L' }, { ID: '2', NAME: 'სართული', PROPERTY_TYPE: 'S' },
      { ID: '3', NAME: 'ბინის ნომერი', PROPERTY_TYPE: 'S' }, { ID: '4', NAME: 'ბლოკი', PROPERTY_TYPE: 'S' }, { ID: '5', NAME: 'ფართის ტიპი', PROPERTY_TYPE: 'L' }] },
    'crm.product.property.get': { result: { VALUES: [
      { ID: '10', VALUE: 'თავისუფალი' }, { ID: '11', VALUE: 'დაჯავშნილი' }, { ID: '12', VALUE: 'გაყიდული' },
      { ID: '13', VALUE: 'ჯავშნის რიგი' }, { ID: '14', VALUE: 'NFS' }, { ID: '20', VALUE: 'ბინა' }, { ID: '21', VALUE: 'პარკინგი' }] } },
    'crm.product.list': { result: products },
  }));
  return { file, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('only Bitrix list/get methods are allowed', () => {
  const allowed = source.match(/ALLOWED = new Set\(\[([^\]]*)\]\)/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
  assert.ok(allowed.length > 0);
  for (const m of allowed) assert.match(m, /\.(list|get)$/);
});

test('no webhook URL or token in the script or its config', () => {
  for (const text of [source, readFileSync(join(root, 'scripts/inventory.config.json'), 'utf8')]) {
    assert.doesNotMatch(text, /\/rest\/\d+\/[A-Za-z0-9]{6,}/);
    assert.doesNotMatch(text, /https?:\/\/[^\s'"`]*biograpi/);
  }
});

test('without the secret: skipped, exit 0, nothing written', () => {
  const before = readFileSync(dataFile);
  const r = run([]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /not set/);
  assert.equal(existsSync(outFile), false);
  assert.equal(readFileSync(dataFile).equals(before), true);
});

test('dry run on a matching catalog: every site apartment matched, nothing written', () => {
  const fx = fixture();
  try {
    const before = readFileSync(dataFile);
    const r = run(['--dry', '--fixture', fx.file]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /\(100\.0%\)/);
    assert.match(r.stdout, /dry run: nothing written/);
    assert.equal(existsSync(outFile), false);
    assert.equal(readFileSync(dataFile).equals(before), true);
  } finally { fx.done(); }
});

test('a failed sync exits 1, writes nothing and prints no URL', () => {
  const fx = fixture('NO-SUCH-SECTION');
  try {
    const r = run(['--fixture', fx.file]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Bitrix24 sync failed/);
    assert.doesNotMatch(r.stdout + r.stderr, /https?:\/\//);
    assert.equal(existsSync(outFile), false);
  } finally { fx.done(); }
});
