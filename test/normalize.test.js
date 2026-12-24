import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalMatchKey, emojiSequence, normalizeText } from '../lib/normalize.js';

test('normalizeText folds Banglish variants and punctuation', () => {
  assert.equal(normalizeText('  Bhalo Achoo!!! '), 'valo acho');
  assert.equal(normalizeText('KEMON ACHHI?'), 'kemon achi');
});

test('emojiSequence keeps grapheme emoji without spaces or VS16', () => {
  assert.equal(emojiSequence('😒 😒'), '😒😒');
  assert.equal(emojiSequence('❤️'), '❤');
  assert.equal(emojiSequence('hello 🥺!'), '🥺');
});

test('canonicalMatchKey supports text, emoji-only and mixed questions', () => {
  assert.equal(canonicalMatchKey('Hello!!!'), 'hello');
  assert.equal(canonicalMatchKey('🥺 🥺'), 'emoji:🥺🥺');
  assert.equal(canonicalMatchKey('Hello 🥺'), 'hello|emoji:🥺');
  assert.equal(canonicalMatchKey('???'), '');
});
