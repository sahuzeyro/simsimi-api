import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteJson, flushScheduledWrites, scheduleAtomicJson } from '../lib/persist.js';

test('atomicWriteJson writes complete JSON via rename', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'simsimi-persist-'));
  const file = path.join(dir, 'data.json');
  try {
    await atomicWriteJson(file, { ok: true, items: [1, 2, 3] });
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf-8')), { ok: true, items: [1, 2, 3] });
    assert.equal((await fs.readdir(dir)).filter((name) => name.includes('.tmp-')).length, 0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('flushScheduledWrites persists the latest scheduled object', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'simsimi-persist-'));
  const file = path.join(dir, 'scheduled.json');
  try {
    scheduleAtomicJson(file, { version: 1 }, 60000);
    scheduleAtomicJson(file, { version: 2 }, 60000);
    await flushScheduledWrites();
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf-8')), { version: 2 });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
