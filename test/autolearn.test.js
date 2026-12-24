import test from 'node:test';
import assert from 'node:assert/strict';
import { dataCache } from '../config.js';
import { recordCandidate } from '../lib/autolearn.js';

test('recordCandidate stores confidence and rejects sensitive content', () => {
  dataCache.simsimi = [];
  dataCache.pendingTeach = [];

  const accepted = recordCandidate({
    askRaw: 'amar nam ki',
    ansRaw: 'Rahim',
    askNorm: 'amar nam ki',
    ansNorm: 'rahim',
    source: 'conversation',
    confidence: 'high',
    senderKey: 'user-1',
    senderName: 'Tester',
    groupID: ''
  });
  assert.equal(accepted.stored, true);
  assert.equal(dataCache.pendingTeach[0].confidence, 'high');

  const sensitive = recordCandidate({
    askRaw: 'amar number koto',
    ansRaw: '01712345678',
    askNorm: 'amar number koto',
    ansNorm: '01712345678',
    source: 'conversation',
    confidence: 'medium',
    senderKey: 'user-2',
    senderName: 'Tester',
    groupID: ''
  });
  assert.equal(sensitive.stored, false);
  assert.equal(sensitive.reason, 'bad-or-sensitive');

  // scheduled persist timer যেন test pending runtime file-এ না লেখে
  dataCache.pendingTeach = [];
});
