import test from 'node:test';
import assert from 'node:assert/strict';
import { firstParam, getParam, paramString, paramValue } from '../lib/params.js';

test('duplicate params use the first value (legacy behaviour)', () => {
  assert.equal(firstParam(['first', 'second']), 'first');
  assert.equal(paramString(['hello', 'world'], 100), 'hello');
  assert.equal(paramValue({ query: { text: ['a', 'b'] } }, 'text'), 'a');
});

test('getParam reads body before query and rejects objects', () => {
  assert.equal(getParam({ body: { ask: 'body' }, query: { ask: 'query' } }, 'ask'), 'body');
  assert.equal(getParam({ query: { ask: { nested: true } } }, 'ask'), '');
  assert.equal(getParam({ query: { n: 42 } }, 'n'), '42');
});
