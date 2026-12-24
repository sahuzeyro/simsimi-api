// lib/persist.js — নিরাপদ ও দক্ষ ডিস্কে লেখা
// SQLite হলো মূল ডাটাবেস (sync সঙ্গে সঙ্গে)। JSON ফাইলগুলো হলো export/backup —
// সেগুলো debounce করে, temp file-এ লিখে atomic rename করা হয়, যাতে crash-এ
// ফাইল অর্ধেক লেখা অবস্থায় না থাকে এবং প্রতি বদলেই পুরো ফাইল লিখতে না হয়।

import fs from 'fs-extra';

const fileLocks = new Map(); // file -> Promise chain

function withFileLock(file, fn) {
  const previous = fileLocks.get(file) || Promise.resolve();
  const result = previous.then(() => fn());
  fileLocks.set(file, result.catch(() => {}));
  return result;
}

export async function atomicWriteJson(file, obj) {
  return withFileLock(file, async () => {
    const tmpFile = `${file}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      await fs.writeJson(tmpFile, obj, { spaces: 2 });
      await fs.rename(tmpFile, file);
    } catch (err) {
      await fs.remove(tmpFile).catch(() => {});
      throw err;
    }
  });
}

// একই ফাইলের জন্য বারবার schedule করলে শুধু শেষ অবস্থাটাই লেখা হবে
const scheduled = new Map(); // file -> { obj, timer }

function scheduleEntry(file, entry, delayMs) {
  if (entry.timer) clearTimeout(entry.timer);
  const generation = entry.generation || 0;
  entry.timer = setTimeout(async () => {
    entry.timer = null;
    try {
      await atomicWriteJson(file, entry.obj);
      if (scheduled.get(file) === entry && (entry.generation || 0) === generation) {
        scheduled.delete(file);
      }
    } catch (err) {
      console.error(`❌ Error saving ${file}:`, err.message);
      // entry scheduled-এই থাকবে, পরের schedule/flush-এ আবার চেষ্টা হবে
    }
  }, delayMs);
  entry.timer.unref?.();
}

export function scheduleAtomicJson(file, obj, delayMs = 800) {
  const existing = scheduled.get(file);
  if (existing) {
    existing.obj = obj;
    existing.generation = (existing.generation || 0) + 1;
    if (!existing.timer) scheduleEntry(file, existing, delayMs);
    return;
  }
  const entry = { obj, timer: null, generation: 0 };
  scheduled.set(file, entry);
  scheduleEntry(file, entry, delayMs);
}

export async function flushScheduledWrites() {
  const entries = [...scheduled.entries()];
  scheduled.clear();
  for (const [, entry] of entries) {
    if (entry.timer) clearTimeout(entry.timer);
  }
  for (const [file, entry] of entries) {
    try {
      await atomicWriteJson(file, entry.obj);
    } catch (err) {
      console.error(`❌ Error flushing ${file}:`, err.message);
    }
  }
}
