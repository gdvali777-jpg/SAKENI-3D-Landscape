import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTACT, whatsappHref, whatsappMessage } from '../../src/data/adapter.js';

const unit = { block: 'A', floor: 14, number: '182' };
const expected = {
  ka: {
    project: 'გამარჯობა, Sakeni 3D ტურიდან გწერთ. [SAKENI-3D]',
    unit: 'გამარჯობა, Sakeni 3D ტურიდან გწერთ (ბლოკი A, სართული 14, ბინა 182). [SAKENI-3D]',
  },
  en: {
    project: "Hello, I'm writing from the Sakeni 3D tour. [SAKENI-3D]",
    unit: "Hello, I'm writing from the Sakeni 3D tour (block A, floor 14, apt 182). [SAKENI-3D]",
  },
  ru: {
    project: 'Здравствуйте, пишу из 3D-тура Sakeni. [SAKENI-3D]',
    unit: 'Здравствуйте, пишу из 3D-тура Sakeni (блок A, этаж 14, кв. 182). [SAKENI-3D]',
  },
};

test('whatsapp text is the project line or the unit line, with no price or id', () => {
  for (const lang of ['ka', 'en', 'ru']) {
    const project = whatsappMessage(lang, null);
    const named = whatsappMessage(lang, unit);
    assert.equal(project, expected[lang].project);
    assert.equal(named, expected[lang].unit);
    assert.equal(named.includes('[SAKENI-3D]'), true);
    assert.equal(/\$|LB-\d{2}-/.test(named), false);
    const href = whatsappHref(lang, unit);
    const url = new URL(href);
    assert.equal(url.searchParams.get('phone'), '995577353581');
    assert.equal(url.searchParams.get('text'), named);
    assert.equal(href.startsWith(`${CONTACT.whatsapp}&text=`), true);
    assert.equal(href.includes('tel:'), false);
  }
  const noBlock = whatsappMessage('en', { floor: 5, number: '501' });
  assert.equal(noBlock, "Hello, I'm writing from the Sakeni 3D tour (floor 5, apt 501). [SAKENI-3D]");
});
