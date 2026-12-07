import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { directoryEntries, filterDirectory, mountDirectory } from '../directory.mjs';

const data = JSON.parse(readFileSync(new URL('../data/local-merchant-prospects.json', import.meta.url), 'utf8'));

test('directory searches the real preview records by category, area and words', () => {
  const entries = directoryEntries(data);
  assert.equal(entries.length, data.food.length + data.groceries.length);
  for (const [category, count] of [['food', data.food.length], ['grocery', data.groceries.length]]) {
    assert.equal(filterDirectory(entries, { category }).length, count);
  }
  assert.ok(filterDirectory(entries, { query: '  MORATIWA spar ', category: 'grocery' })
    .some(entry => /superspar/i.test(entry.name)));
  const village = filterDirectory(entries, { area: 'mphanama' });
  assert.ok(village.length > 0 && village.every(entry => entry.area === 'Mphanama'));
  assert.deepEqual(filterDirectory(entries, { query: 'no-such-listing-9f44' }), []);
});

function mockDirectory() {
  const node = (tag = '') => ({
    tag, value: '', children: [], listeners: {}, textContent: '', disabled: true,
    addEventListener(name, handler) { this.listeners[name] = handler; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; }
  });
  const controls = Object.fromEntries(['search', 'category', 'area', 'status', 'results']
    .map(name => ['directory-' + name, node()]));
  return { controls, doc: { getElementById: id => controls[id], createElement: tag => node(tag) } };
}

test('directory renders text only and responds to input or a failed load', async () => {
  const { doc, controls } = mockDirectory();
  const results = controls['directory-results'], search = controls['directory-search'];
  const unsafeLookingName = '<em>Example</em>';
  await mountDirectory(doc, async url => {
    assert.equal(url, '/data/local-merchant-prospects.json');
    return { ok: true, json: async () => ({ food: [{ name: unsafeLookingName, area: 'Groblersdal' }], groceries: [] }) };
  });
  assert.equal(search.disabled, false);
  assert.equal(results.children[0].children.find(child => child.tag === 'h2').textContent, unsafeLookingName);
  search.value = 'no match';
  search.listeners.input();
  assert.deepEqual(results.children, []);
  assert.match(controls['directory-status'].textContent, /No businesses match/);
  const error = mockDirectory();
  await mountDirectory(error.doc, async () => ({ ok: false }));
  assert.match(error.controls['directory-status'].textContent, /couldn’t load/);
  assert.equal(error.controls['directory-search'].disabled, true);
});
