import test from 'node:test';
import assert from 'node:assert/strict';
import { findMatch } from '../lib/sim.js';
import { canonicalMatchKey, normalizeText } from '../lib/normalize.js';

const data = [
  { ask: 'kemon acho', ans: ['valo achi'] },
  { ask: 'amar nam ki', ans: ['Rahim'] },
  { ask: '🥺', ans: ['pleading reply'] }
];

function find(raw) {
  return findMatch(data, normalizeText(raw), canonicalMatchKey(raw));
}

test('exact and variant spellings match', () => {
  assert.equal(find('Kemon achoo!')?.ans[0], 'valo achi');
});

test('emoji-only question exact matches', () => {
  assert.equal(find('🥺')?.ans[0], 'pleading reply');
  assert.equal(find('🥺 ')?.ans[0], 'pleading reply');
});

test('weak partial match does not return a wrong answer', () => {
  assert.equal(find('amar'), null);
});

test('close misspelling with enough token coverage matches', () => {
  assert.equal(find('amar nam ky')?.ans[0], 'Rahim');
});
