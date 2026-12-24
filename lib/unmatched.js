// lib/unmatched.js — উত্তর না থাকা প্রশ্ন জমা রাখা
// /simsimi-এ fallback হলে প্রশ্নটা এখানে count সহ জমবে (lib/assets/unmatched.json)।
// পরে GET /unmatched দিয়ে দেখা যায় কোন প্রশ্ন সবচেয়ে বেশি জিজ্ঞেস হয়েছে।
// ব্যক্তিগত তথ্যযুক্ত (phone/email ইত্যাদি) প্রশ্ন এখানে জমা রাখা হয় না।

import { dataCache, filePaths } from '../config.js';
import { atomicWriteJson } from "./persist.js";
import { containsSensitiveInfo } from "./contentFilter.js";

const MAX_KEYS = 5000;
let writeTimer = null;
let dirty = false;

async function flushWrite() {
  if (!dirty) return;
  dirty = false;
  try {
    await atomicWriteJson(filePaths.unmatchedFile, dataCache.unmatched);
  } catch (err) {
    console.error("❌ Error saving unmatched questions:", err.message);
    dirty = true;
  }
}

function scheduleWrite() {
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    flushWrite();
  }, 1000);
  writeTimer.unref?.();
}

export async function flushUnmatchedNow() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  await flushWrite();
}

export function recordUnmatched(normalizedQuery, rawText) {
  const key = String(normalizedQuery || "").trim().toLowerCase();
  if (!key) return;
  const example = String(rawText || key).slice(0, 200);
  // ব্যক্তিগত তথ্য থাকলে log-এ রাখবো না
  if (containsSensitiveInfo(key) || containsSensitiveInfo(example)) return;

  if (!dataCache.unmatched || typeof dataCache.unmatched !== "object") {
    dataCache.unmatched = {};
  }
  const existing = dataCache.unmatched[key];
  if (!existing && Object.keys(dataCache.unmatched).length >= MAX_KEYS) return;

  const now = new Date().toISOString();
  dataCache.unmatched[key] = existing || {
    count: 0,
    firstSeen: now,
    lastSeen: now,
    example
  };
  dataCache.unmatched[key].count += 1;
  dataCache.unmatched[key].lastSeen = now;
  dirty = true;
  scheduleWrite();
}

export function getTopUnmatched(limit = 50) {
  const all = dataCache.unmatched || {};
  return Object.entries(all)
    .map(([ask, rec]) => ({
      ask,
      count: rec.count || 0,
      example: rec.example || ask,
      firstSeen: rec.firstSeen || null,
      lastSeen: rec.lastSeen || null
    }))
    .sort((a, b) => (b.count - a.count) || String(b.lastSeen).localeCompare(String(a.lastSeen)))
    .slice(0, limit);
}
