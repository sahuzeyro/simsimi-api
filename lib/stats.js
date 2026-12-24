// lib/stats.js — আসল হিসাব (/stats)
// Frontend আগেই এই endpoint call করত, কিন্তু backend route ছিল না (demo data দেখাত)।
// এখানে server চলাকালীন hits/teach count মনে রাখা হয়।

import os from "os";
import fs from "fs";
import { dataCache } from "../config.js";

export const statsState = {
  startedAt: Date.now(),
  totalHits: 0,
  routes: {},
  teaches: 0
};

export function recordHit(req) {
  const route = req.path || "/";
  statsState.totalHits += 1;
  statsState.routes[route] = (statsState.routes[route] || 0) + 1;
}

export function recordTeach() {
  statsState.teaches += 1;
  repliesCache.at = 0; // মোট উত্তরের সংখ্যা বদলেছে — cache invalid
}

let repliesCache = { at: 0, value: 0 };
export function invalidateRepliesCache() {
  repliesCache.at = 0;
}

function totalRepliesCached() {
  const now = Date.now();
  if (repliesCache.at && now - repliesCache.at < 30000) return repliesCache.value;
  const data = dataCache.simsimi || [];
  const value = data.reduce((sum, item) => sum + (item.ans?.length || 0), 0);
  repliesCache = { at: now, value };
  return value;
}

function formatUptime(totalSeconds) {
  const s = Math.floor(totalSeconds);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

function storageUsagePercent() {
  try {
    const st = fs.statfsSync(".");
    const total = Number(st.blocks) * Number(st.bsize);
    const free = Number(st.bfree) * Number(st.bsize);
    if (!total) return 0;
    return Math.round(((total - free) / total) * 100);
  } catch {
    return 0;
  }
}

export function getStats() {
  const cpuCount = os.cpus().length || 1;
  const cpuUsage = Math.min(100, Math.round(((os.loadavg()[0] || 0) / cpuCount) * 100));
  const totalMem = os.totalmem();
  const ramUsage = totalMem ? Math.round(((totalMem - os.freemem()) / totalMem) * 100) : 0;
  const data = dataCache.simsimi || [];

  return {
    code: 200,
    // Frontend (public/index.html) এই নামগুলোই পড়ে:
    total_hits: statsState.totalHits,
    total_teaches: statsState.teaches,
    cpu_usage: cpuUsage,
    ram_usage: ramUsage,
    storage_usage: storageUsagePercent(),
    uptime: formatUptime(process.uptime()),
    // অতিরিক্ত তথ্য:
    totalHits: statsState.totalHits,
    totalTeaches: statsState.teaches,
    totalQuestions: data.length,
    totalReplies: totalRepliesCached(),
    uptime_seconds: Math.floor(process.uptime()),
    startedAt: new Date(statsState.startedAt).toISOString(),
    routes: statsState.routes,
    author: "CYBER ULLASH"
  };
}
