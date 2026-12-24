import test from 'node:test';
import assert from 'node:assert/strict';
import { containsSensitiveInfo, isBadContent } from '../lib/contentFilter.js';

test('sensitive info detection covers email and phone-like data', () => {
  assert.equal(containsSensitiveInfo('mail me at test@example.com'), true);
  assert.equal(containsSensitiveInfo('call 01712345678'), true);
  assert.equal(containsSensitiveInfo('amar password eta'), true);
  assert.equal(containsSensitiveInfo('kemon acho'), false);
});

test('bad content includes spam links', () => {
  assert.equal(isBadContent('visit https://example.com/free-money'), true);
  assert.equal(isBadContent('valo acho'), false);
});
